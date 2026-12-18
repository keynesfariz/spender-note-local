import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  endOfMonth,
  format,
  formatDistanceToNow,
  isValid,
  parse,
  parseISO,
} from "date-fns"

import type { TransactionListItem } from "./api/types.generated"
import {
  DEFAULT_NUMBER_FORMAT,
  applySeparatorsToParts,
  getCurrencyExponent,
  type NumberFormatConfig,
} from "./number-format"

const currencyFormatterCache = new Map<string, Intl.NumberFormat>()
const dateTimeFormatterCache = new Map<string, Intl.DateTimeFormat>()

function getCurrencyFormatter(
  currency: string,
  exponent: number
): Intl.NumberFormat | null {
  const cached = currencyFormatterCache.get(currency)
  if (cached) return cached
  try {
    const formatter = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: exponent,
      maximumFractionDigits: exponent,
    })
    currencyFormatterCache.set(currency, formatter)
    return formatter
  } catch {
    return null
  }
}

function getDateTimeFormatter(
  locale: string,
  timeZone: string,
  options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  const key = `${locale}|${timeZone}|${JSON.stringify(options)}`
  let formatter = dateTimeFormatterCache.get(key)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, { ...options, timeZone })
    dateTimeFormatterCache.set(key, formatter)
  }
  return formatter
}

export function formatMinorCurrency(
  amountMinor: number,
  currency: string,
  config: NumberFormatConfig = DEFAULT_NUMBER_FORMAT
): string {
  const code = currency.trim().toUpperCase()
  const exponent = getCurrencyExponent(code)
  const formatter = getCurrencyFormatter(code, exponent)
  const value = amountMinor / 10 ** exponent
  if (formatter) {
    return applySeparatorsToParts(formatter.formatToParts(value), config)
  }
  return `${code} ${value.toFixed(exponent)}`
}

const compactNumberFormatter = new Intl.NumberFormat("en-US", {
  notation: "compact",
  compactDisplay: "short",
  maximumFractionDigits: 1,
})

export function formatMinorCompact(
  amountMinor: number,
  currency: string,
  config: NumberFormatConfig = DEFAULT_NUMBER_FORMAT
): string {
  if (amountMinor === 0) return "0"
  const code = currency.trim().toUpperCase()
  const exponent = getCurrencyExponent(code)
  const major = amountMinor / 10 ** exponent
  return applySeparatorsToParts(
    compactNumberFormatter.formatToParts(major),
    config
  )
}

export function formatSignedMinor(
  amountMinor: number,
  currency: string,
  config: NumberFormatConfig = DEFAULT_NUMBER_FORMAT
): string {
  const formatted = formatMinorCurrency(amountMinor, currency, config)
  return amountMinor > 0 ? `+${formatted}` : formatted
}

export function transactionKindLabel(
  kind: TransactionListItem["kind"]
): string {
  if (kind === "transfer") return "Transfer"
  if (kind === "income") return "Income"
  return "Expense"
}

export function formatTransactionAmount(
  {
    kind,
    amount_minor,
    currency,
    destination_amount_minor,
    destination_currency,
  }: Pick<
    TransactionListItem,
    | "kind"
    | "amount_minor"
    | "currency"
    | "destination_amount_minor"
    | "destination_currency"
  >,
  config: NumberFormatConfig = DEFAULT_NUMBER_FORMAT
): string {
  const amount = formatMinorCurrency(amount_minor, currency, config)
  if (
    kind === "transfer" &&
    destination_amount_minor != null &&
    destination_currency &&
    currency !== destination_currency
  ) {
    return `${amount} → ${formatMinorCurrency(destination_amount_minor, destination_currency, config)}`
  }
  return amount
}

function normalizeDecimalAmountString(raw: string, exponent: number): string {
  let trimmed = raw
    .trim()
    .replace(/^(?:[A-Za-z]{1,4}|\$|€|£|¥|₩|₫|₱|₹|฿)\s*/u, "")
    .replace(/\s*(?:[A-Za-z]{2,4})$/u, "")
    .trim()

  if (exponent > 0 && /^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return trimmed
  }

  const grouped =
    /^(-?)(\d{1,3}(?:\.\d{3})+)(?:,(\d+))?$/.exec(trimmed) ??
    /^(-?)(\d{1,3}(?:,\d{3})+)(?:\.(\d+))?$/.exec(trimmed)
  if (grouped) {
    const [, sign, whole, fraction] = grouped
    trimmed = `${sign}${whole.replace(/[.,]/g, "")}${fraction ? `.${fraction}` : ""}`
  } else {
    trimmed = trimmed.replace(/^(-?\d+),(\d+)$/, "$1.$2")
  }

  return exponent === 0 ? trimmed.replace(/^(-?\d+)\.0+$/, "$1") : trimmed
}

export function groupAmountInput(value: string): string {
  const match = /^(-?\d+)(\.\d*)?$/.exec(value.trim())
  if (!match) return value
  return match[1].replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (match[2] ?? "")
}

export function parseDecimalToMinorClient(
  raw: string,
  currency: string
): number {
  const exponent = getCurrencyExponent(currency.trim().toUpperCase())
  const cleaned = normalizeDecimalAmountString(raw, exponent)
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
    throw new Error("Enter a valid numeric amount.")
  }
  const negative = cleaned.startsWith("-")
  const unsigned = negative ? cleaned.slice(1) : cleaned
  const [whole, frac = ""] = unsigned.split(".")
  if (frac.length > exponent) {
    throw new Error(
      `${currency.toUpperCase()} supports at most ${exponent} decimal places.`
    )
  }
  const paddedFrac = frac.padEnd(exponent, "0")
  const minor = Number(`${whole}${paddedFrac}`)
  if (!Number.isSafeInteger(minor)) {
    throw new Error("Amount is too large.")
  }
  return negative ? -minor : minor
}

export function minorToDecimalInput(
  amountMinor: number,
  currency: string
): string {
  const exponent = getCurrencyExponent(currency.trim().toUpperCase())
  const divisor = 10 ** exponent
  return (amountMinor / divisor).toFixed(exponent)
}

export function formatUtcInTimezone(
  utcIso: string,
  timeZone: string | null | undefined,
  options: Intl.DateTimeFormatOptions = {
    dateStyle: "medium",
    timeStyle: "short",
  }
): string {
  const parsed = parseISO(utcIso)
  if (!isValid(parsed)) return utcIso
  try {
    return getDateTimeFormatter("en-US", timeZone || "UTC", options).format(
      parsed
    )
  } catch {
    return utcIso
  }
}

export function formatRelativeUtc(utcIso: string): string {
  const parsed = parseISO(utcIso)
  if (!isValid(parsed)) return utcIso
  return formatDistanceToNow(parsed, { addSuffix: true })
}

export function isoDateStringToDate(dateStr: string): Date | undefined {
  const trimmed = dateStr.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return undefined
  const parsed = parse(trimmed, "yyyy-MM-dd", new Date())
  return isValid(parsed) ? parsed : undefined
}

export function dateToIsoDateString(date: Date): string {
  return format(date, "yyyy-MM-dd")
}

export function formatDateString(dateStr: string): string {
  const parsed = isoDateStringToDate(dateStr)
  if (!parsed) return dateStr
  return format(parsed, "MMM d, yyyy")
}

export function formatDateRangeLabel(fromStr: string, toStr: string): string {
  const fromDate = isoDateStringToDate(fromStr)
  const toDate = isoDateStringToDate(toStr || fromStr)
  if (!fromDate) return "Pick a date"
  if (!toDate || fromStr === toStr || !toStr) {
    return format(fromDate, "MMM d, yyyy")
  }
  return `${format(fromDate, "MMM d, yyyy")} – ${format(toDate, "MMM d, yyyy")}`
}

export function getTodayDateString(timeZone?: string | null): string {
  return utcToDateInputValue(new Date().toISOString(), timeZone)
}

export function shiftDateRange(
  fromStr: string,
  toStr: string,
  direction: -1 | 1
): { from: string; to: string } {
  const fromDate = isoDateStringToDate(fromStr)
  const toDate = isoDateStringToDate(toStr || fromStr)
  if (!fromDate || !toDate) {
    return { from: fromStr, to: toStr || fromStr }
  }
  const spanDays = Math.max(1, differenceInCalendarDays(toDate, fromDate) + 1)
  const delta = direction * spanDays
  return {
    from: dateToIsoDateString(addDays(fromDate, delta)),
    to: dateToIsoDateString(addDays(toDate, delta)),
  }
}

export function shiftYearMonth(yearMonth: string, delta: number): string {
  const parsed = parse(yearMonth.trim(), "yyyy-MM", new Date())
  if (!isValid(parsed)) return yearMonth
  return format(addMonths(parsed, delta), "yyyy-MM")
}

export function formatYearMonthLabel(
  yearMonth: string | null | undefined
): string {
  if (!yearMonth) return ""
  const parsed = parse(yearMonth.trim(), "yyyy-MM", new Date())
  if (!isValid(parsed)) return yearMonth
  return format(parsed, "MMMM yyyy")
}

export function yearMonthToDateRange(
  yearMonth: string
): { from: string; to: string } | null {
  const parsed = parse(yearMonth.trim(), "yyyy-MM", new Date())
  if (!isValid(parsed)) return null
  return {
    from: format(parsed, "yyyy-MM-01"),
    to: format(endOfMonth(parsed), "yyyy-MM-dd"),
  }
}

function formatPartsMap(
  formatter: Intl.DateTimeFormat,
  date: Date
): Record<string, string> {
  const map: Record<string, string> = {}
  for (const part of formatter.formatToParts(date)) {
    map[part.type] = part.value
  }
  return map
}

export function utcToDateInputValue(
  utcIso: string,
  timeZone: string | null | undefined
): string {
  const parsed = parseISO(utcIso)
  if (!isValid(parsed)) return ""
  try {
    const { year = "2026", month = "01", day = "01" } = formatPartsMap(
      getDateTimeFormatter("en-CA", timeZone || "UTC", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }),
      parsed
    )
    return `${year}-${month}-${day}`
  } catch {
    return utcIso.slice(0, 10)
  }
}

function getTimeZoneOffsetMs(epochMs: number, timeZone: string): number {
  const parts = formatPartsMap(
    getDateTimeFormatter("en-US", timeZone, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }),
    new Date(epochMs)
  )

  const zonedAsUtc = Date.UTC(
    Number(parts.year ?? 0),
    Number(parts.month ?? 0) - 1,
    Number(parts.day ?? 0),
    Number(parts.hour ?? 0) % 24,
    Number(parts.minute ?? 0),
    Number(parts.second ?? 0)
  )
  return zonedAsUtc - epochMs
}

export function utcToTimeInputValue(
  utcIso: string,
  timeZone: string | null | undefined,
  includeSeconds = false
): string {
  const parsed = parseISO(utcIso)
  if (!isValid(parsed)) return ""
  try {
    const { hour = "00", minute = "00", second = "00" } = formatPartsMap(
      getDateTimeFormatter("en-US", timeZone || "UTC", {
        hour: "2-digit",
        minute: "2-digit",
        second: includeSeconds ? "2-digit" : undefined,
        hourCycle: "h23",
      }),
      parsed
    )
    const normalizedHour = hour === "24" ? "00" : hour
    return includeSeconds
      ? `${normalizedHour}:${minute}:${second}`
      : `${normalizedHour}:${minute}`
  } catch {
    return utcIso.slice(11, includeSeconds ? 19 : 16)
  }
}

function parseDateTimeParts(dateStr: string, timeStr: string) {
  const trimmedDate = dateStr.trim()
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmedDate)
  if (!dateMatch) {
    throw new Error("Date must be in YYYY-MM-DD format.")
  }
  const timeMatch = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(timeStr.trim())
  if (!timeMatch) {
    throw new Error("Time must be in HH:mm or HH:mm:ss format.")
  }

  const hour = Number(timeMatch[1])
  const minute = Number(timeMatch[2])
  const second = timeMatch[3] ? Number(timeMatch[3]) : 0
  if (hour > 23 || minute > 59 || second > 59) {
    throw new Error("Enter a valid time.")
  }

  return {
    trimmedDate,
    year: Number(dateMatch[1]),
    month: Number(dateMatch[2]),
    day: Number(dateMatch[3]),
    hour,
    minute,
    second,
  }
}

export function dateTimeInputToUtcIso(
  dateStr: string,
  timeStr: string,
  timeZone?: string | null
): string {
  const { trimmedDate, year, month, day, hour, minute, second } =
    parseDateTimeParts(dateStr, timeStr)

  const tz = timeZone?.trim() || "UTC"
  if (tz === "UTC") {
    const pad2 = (n: number) => String(n).padStart(2, "0")
    return `${trimmedDate}T${pad2(hour)}:${pad2(minute)}:${pad2(second)}Z`
  }

  const targetUtc = Date.UTC(year, month - 1, day, hour, minute, second)
  let guess = targetUtc
  for (let i = 0; i < 3; i++) {
    const next = targetUtc - getTimeZoneOffsetMs(guess, tz)
    if (next === guess) break
    guess = next
  }

  return new Date(guess).toISOString().replace(/\.\d{3}Z$/, "Z")
}

export function dateInputToUtcIso(
  dateStr: string,
  timeZone?: string | null
): string {
  return dateTimeInputToUtcIso(dateStr, "00:00:00", timeZone)
}

export function formatTxCount(count: number): string {
  return `${count} transaction${count === 1 ? "" : "s"}`
}
