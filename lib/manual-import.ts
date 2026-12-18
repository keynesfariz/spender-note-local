import type { ImportManualTransactionRowInput } from "@/lib/api/transactions"
import { DEFAULT_CATEGORY } from "@/lib/categories"
import { dateTimeInputToUtcIso } from "@/lib/format"
import {
  DEFAULT_NUMBER_FORMAT,
  parseFormattedAmountToMinor,
  stripCurrencyAffixes,
  type NumberFormatConfig,
} from "@/lib/number-format"

export type ManualImportParseContext = {
  defaultCurrency: string
  timezone: string
  categories: string[]
  tags: string[]
  numberFormat?: NumberFormatConfig
}

type ManualImportPromptInput = {
  accountName: string
  accountType: string
  currency: string
  timezone: string
  categories: string[]
  tags: string[]
  customInstructions?: string
}

export type ParsedManualImportRow = {
  index: number
  valid: boolean
  error?: string
  kind: "expense" | "income"
  amountDisplay: string
  amountMinor: number
  currency: string
  dateDisplay: string
  occurredAtUtc: string
  remark: string
  rawCategory: string
  resolvedCategory: string
  categoryMatched: boolean
  matchedTags: string[]
  droppedTags: string[]
  note: string
  payload?: ImportManualTransactionRowInput
}

export type ParseManualImportResult = {
  rows: ParsedManualImportRow[]
  error?: string
}

function buildManualImportExampleJson(currency: string): string {
  const sampleAmount = currency === "IDR" || currency === "JPY" ? 45000 : 12.5
  return JSON.stringify(
    {
      transactions: [
        {
          date: "2026-11-15",
          time: "14:30:00",
          amount: sampleAmount,
          currency,
          kind: "expense",
          remark: "Coffee Shop",
          category: "Food & Drink",
          tags: ["coffee"],
          note: "Iced latte",
        },
        {
          date: "2026-11-16",
          amount: sampleAmount * 10,
          currency,
          kind: "income",
          remark: "Client Refund",
          category: "Other",
          tags: [],
          note: "",
        },
      ],
    },
    null,
    2
  )
}

export function buildManualImportPrompt(
  input: ManualImportPromptInput
): string {
  const categoriesList =
    input.categories.length > 0 ? input.categories.join(", ") : DEFAULT_CATEGORY
  const tagsList = input.tags.length > 0 ? input.tags.join(", ") : "(none)"
  const customBlock = input.customInstructions?.trim()
    ? `\nAdditional user instructions:\n${input.customInstructions.trim()}\n`
    : ""

  return `You are extracting bank/card statement transactions from the attached PDF into a strict JSON file for my personal finance app.

Account context:
- Account: ${input.accountName} (${input.accountType})
- Default currency: ${input.currency}
- Timezone: ${input.timezone}

Available categories (use ONLY exact names from this list, or "${DEFAULT_CATEGORY}" if unsure):
${categoriesList}

Available tags (use ONLY exact names from this list; omit if none apply):
${tagsList}

Extraction rules:
1. Extract every transaction from the statement as an object inside the top-level "transactions" array.
2. "amount": positive number in major currency units (no currency symbols, no negative sign).
3. "currency": 3-letter ISO currency code. Default to "${input.currency}" if not explicitly shown.
4. "date": transaction date in "YYYY-MM-DD" format.
5. "time": optional transaction time in "HH:MM:SS" (24-hour, in ${input.timezone}). Omit or leave empty if the PDF only shows a date.
6. "remark": concise description or cleaned remark.
7. "note": optional extra context from the statement description (empty string if none).
8. "kind": MUST be either "expense" or "income".
9. "category": best matching category from the available categories list above.
10. "tags": array of matching tag names from the available tags list above (empty array if none).
${customBlock}
Return ONLY valid JSON matching this exact structure (no extra commentary):

\`\`\`json
${buildManualImportExampleJson(input.currency)}
\`\`\``
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim()
  const fenceMatch = trimmed.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i)
  if (fenceMatch) {
    return fenceMatch[1].trim()
  }
  return trimmed
}

function normalizeTimestampToUtc(
  rawDate: unknown,
  rawTime: unknown,
  timezone: string
): { dateDisplay: string; occurredAtUtc?: string; error?: string } {
  const dateStr = typeof rawDate === "string" ? rawDate.trim() : ""
  if (!dateStr) {
    return { dateDisplay: "", error: "Missing transaction date." }
  }

  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(dateStr)) {
    return { dateDisplay: dateStr, occurredAtUtc: dateStr }
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return {
      dateDisplay: dateStr,
      error: "Date must be YYYY-MM-DD or UTC ISO-8601.",
    }
  }

  const timeStr = typeof rawTime === "string" ? rawTime.trim() : ""
  let normalizedTime = "12:00"
  let display = dateStr
  if (timeStr) {
    const match = timeStr.match(/^(\d{2}):(\d{2})(?::(\d{2}))?$/)
    if (!match) {
      return {
        dateDisplay: `${dateStr} ${timeStr}`,
        error: "Time must be HH:MM or HH:MM:SS.",
      }
    }
    normalizedTime = `${match[1]}:${match[2]}`
    display = `${dateStr} ${timeStr}`
  }

  let utcIso: string
  try {
    utcIso = dateTimeInputToUtcIso(dateStr, normalizedTime, timezone)
  } catch {
    return {
      dateDisplay: display,
      error: "Could not convert date/time using configured timezone.",
    }
  }
  return { dateDisplay: display, occurredAtUtc: utcIso }
}

function extractImportItems(parsed: unknown): unknown[] | null {
  if (Array.isArray(parsed)) return parsed
  if (parsed && typeof parsed === "object") {
    const candidate = (parsed as { transactions?: unknown }).transactions
    if (Array.isArray(candidate)) return candidate
  }
  return null
}

function buildNormalizedLookup(values: readonly string[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const value of values) {
    map.set(value.trim().toLowerCase(), value)
  }
  return map
}

function trimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

function resolveImportTags(
  rawTags: unknown,
  tagByNorm: ReadonlyMap<string, string>
): { matchedTags: string[]; droppedTags: string[] } {
  const matchedTags: string[] = []
  const droppedTags: string[] = []
  if (!Array.isArray(rawTags)) {
    return { matchedTags, droppedTags }
  }

  const seenMatched = new Set<string>()
  for (const rawTag of rawTags) {
    const trimmed = trimmedString(rawTag)
    if (!trimmed) continue
    const canonical = tagByNorm.get(trimmed.toLowerCase())
    if (!canonical) {
      droppedTags.push(trimmed)
      continue
    }
    if (!seenMatched.has(canonical)) {
      seenMatched.add(canonical)
      matchedTags.push(canonical)
    }
  }
  return { matchedTags, droppedTags }
}

function parseRawAmountToMinor(
  rawAmount: unknown,
  rawAmountStr: string,
  currency: string,
  numberFormat: NumberFormatConfig
): number | null {
  try {
    if (typeof rawAmount === "number") {
      return parseFormattedAmountToMinor(
        rawAmountStr,
        currency,
        DEFAULT_NUMBER_FORMAT,
        { requirePositive: true }
      )
    }
    const stripped = stripCurrencyAffixes(rawAmountStr)
    return parseFormattedAmountToMinor(stripped, currency, numberFormat, {
      requirePositive: true,
    })
  } catch {
    return null
  }
}

function parseImportAmount(
  rawAmount: unknown,
  currency: string,
  currencyValid: boolean,
  numberFormat: NumberFormatConfig
): { rawAmountStr: string; amountMinor: number | null } {
  const rawAmountStr =
    typeof rawAmount === "number" ? String(rawAmount) : trimmedString(rawAmount)
  const amountMinor = currencyValid
    ? parseRawAmountToMinor(rawAmount, rawAmountStr, currency, numberFormat)
    : null
  return { rawAmountStr, amountMinor }
}

function collectRowValidationErrors(fields: {
  rawKindInput: unknown
  kindValid: boolean
  currency: string
  currencyValid: boolean
  amountMinor: number | null
  ts: { occurredAtUtc?: string; error?: string }
  remark: string
}): string[] {
  const errors: string[] = []
  if (!fields.kindValid) {
    errors.push(
      `Unsupported kind "${String(fields.rawKindInput)}" (use expense or income).`
    )
  }
  if (!fields.currencyValid) {
    errors.push(`Invalid currency "${fields.currency}".`)
  }
  if (fields.amountMinor === null || fields.amountMinor <= 0) {
    errors.push("Amount must be greater than zero.")
  }
  if (fields.ts.error || !fields.ts.occurredAtUtc) {
    errors.push(fields.ts.error ?? "Invalid date.")
  }
  if (!fields.remark) {
    errors.push("Remark is required.")
  }
  return errors
}

type ParsedImportFields = {
  rawKindInput: unknown
  kind: "expense" | "income"
  kindValid: boolean
  currency: string
  currencyValid: boolean
  rawAmountStr: string
  amountMinor: number | null
  ts: { dateDisplay: string; occurredAtUtc?: string; error?: string }
  remark: string
  rawCategory: string
  matchedCategory: string | undefined
  resolvedCategory: string
  matchedTags: string[]
  droppedTags: string[]
  note: string
}

function resolveImportKind(rawKindInput: unknown): {
  kind: "expense" | "income"
  kindValid: boolean
} {
  const rawKind = trimmedString(rawKindInput).toLowerCase() || "expense"
  const kindValid = rawKind === "expense" || rawKind === "income"
  return { kind: kindValid ? rawKind : "expense", kindValid }
}

type NormalizedImportContext = {
  defaultCurrency: string
  timezone: string
  categoryByNorm: ReadonlyMap<string, string>
  tagByNorm: ReadonlyMap<string, string>
  numberFormat: NumberFormatConfig
}

function parseRawImportFields(
  obj: Record<string, unknown>,
  context: NormalizedImportContext
): ParsedImportFields {
  const { kind, kindValid } = resolveImportKind(obj.kind)

  const currency =
    trimmedString(obj.currency).toUpperCase() || context.defaultCurrency
  const currencyValid = /^[A-Z]{3}$/.test(currency)

  const { rawAmountStr, amountMinor } = parseImportAmount(
    obj.amount,
    currency,
    currencyValid,
    context.numberFormat
  )
  const ts = normalizeTimestampToUtc(
    obj.date ?? obj.occurred_at_utc ?? obj.timestamp,
    obj.time,
    context.timezone
  )

  const rawRemark = trimmedString(obj.remark)
  const remark = !rawRemark && kind === "income" ? "Income" : rawRemark

  const rawCategory = trimmedString(obj.category)
  const matchedCategory = rawCategory
    ? context.categoryByNorm.get(rawCategory.toLowerCase())
    : undefined
  const { matchedTags, droppedTags } = resolveImportTags(
    obj.tags,
    context.tagByNorm
  )

  return {
    rawKindInput: obj.kind,
    kind,
    kindValid,
    currency,
    currencyValid,
    rawAmountStr,
    amountMinor,
    ts,
    remark,
    rawCategory,
    matchedCategory,
    resolvedCategory: matchedCategory ?? DEFAULT_CATEGORY,
    matchedTags,
    droppedTags,
    note: trimmedString(obj.note),
  }
}

function buildImportRowPayload(
  fields: ParsedImportFields
): ImportManualTransactionRowInput {
  return {
    kind: fields.kind,
    amount_minor: fields.amountMinor!,
    currency: fields.currency,
    occurred_at_utc: fields.ts.occurredAtUtc!,
    remark: fields.remark,
    category: fields.resolvedCategory,
    tag_names: fields.matchedTags,
    note: fields.note || undefined,
  }
}

function displayOrDash(value: string): string {
  return value || "—"
}

function parseManualImportRow(
  item: unknown,
  idx: number,
  context: NormalizedImportContext
): ParsedManualImportRow {
  const obj =
    item && typeof item === "object" ? (item as Record<string, unknown>) : {}
  const fields = parseRawImportFields(obj, context)
  const errors = collectRowValidationErrors(fields)
  const valid = errors.length === 0

  return {
    index: idx,
    valid,
    error: valid ? undefined : errors.join(" "),
    kind: fields.kind,
    amountDisplay: displayOrDash(fields.rawAmountStr),
    amountMinor: fields.amountMinor ?? 0,
    currency: fields.currency,
    dateDisplay: displayOrDash(fields.ts.dateDisplay),
    occurredAtUtc: fields.ts.occurredAtUtc ?? "",
    remark: displayOrDash(fields.remark),
    rawCategory: fields.rawCategory,
    resolvedCategory: fields.resolvedCategory,
    categoryMatched: Boolean(fields.matchedCategory),
    matchedTags: fields.matchedTags,
    droppedTags: fields.droppedTags,
    note: fields.note,
    payload: valid ? buildImportRowPayload(fields) : undefined,
  }
}

export function parseManualImportJson(
  rawInput: string,
  options: ManualImportParseContext
): ParseManualImportResult {
  const cleaned = stripJsonCodeFences(rawInput)
  if (!cleaned) {
    return { rows: [], error: "Paste JSON or upload a .json file to preview." }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    return {
      rows: [],
      error: "Invalid JSON syntax. Check that the LLM returned complete JSON.",
    }
  }

  const items = extractImportItems(parsed)
  if (!items) {
    return {
      rows: [],
      error:
        'Expected a JSON object with a "transactions" array (or a top-level array).',
    }
  }
  if (items.length === 0) {
    return { rows: [], error: "No transactions found in the JSON payload." }
  }

  const context: NormalizedImportContext = {
    defaultCurrency: options.defaultCurrency,
    timezone: options.timezone,
    categoryByNorm: buildNormalizedLookup(options.categories),
    tagByNorm: buildNormalizedLookup(options.tags),
    numberFormat: options.numberFormat ?? DEFAULT_NUMBER_FORMAT,
  }

  return {
    rows: items.map((item, idx) => parseManualImportRow(item, idx, context)),
  }
}
