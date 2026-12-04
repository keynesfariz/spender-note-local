import type {
  combineTransactionsApi,
  updateTransactionApi,
} from "./api/transactions"
import type {
  TagSummary,
  TransactionEnrichmentPreview,
  TransactionListItem,
} from "./api/types.generated"
import { DEFAULT_CATEGORY } from "./categories"
import {
  dateTimeInputToUtcIso,
  groupAmountInput,
  minorToDecimalInput,
  parseDecimalToMinorClient,
  utcToDateInputValue,
  utcToTimeInputValue,
} from "./format"

export const UNASSIGNED_ACCOUNT = "__unassigned__"

export function normalizeAccountId(
  accountId: string | null | undefined
): string | null {
  if (!accountId || accountId === UNASSIGNED_ACCOUNT) return null
  return accountId
}

export function getInspectorBaselineKey(
  updatedAtUtc: string,
  timezone?: string | null
): string {
  return `${updatedAtUtc}|${timezone ?? ""}`
}

export function shouldSyncInspectorDraft(
  state: Pick<TransactionDraftState, "baseline" | "edits">,
  sourceKey: string,
  { isEnriching }: { isEnriching: boolean }
): boolean {
  return (
    state.edits.size === 0 &&
    !isEnriching &&
    state.baseline?.key !== sourceKey
  )
}

export function getPrimaryCombineTransaction(
  transactions: readonly TransactionListItem[]
): TransactionListItem | undefined {
  let primary: TransactionListItem | undefined
  for (const tx of transactions) {
    if (
      !primary ||
      tx.occurred_at_utc.localeCompare(primary.occurred_at_utc) > 0
    ) {
      primary = tx
    }
  }
  return primary
}

export type InspectorDraftField =
  | "remark"
  | "amount"
  | "category"
  | "tags"
  | "account"
  | "date"
  | "note"
  | "conversion"

export type MagicField =
  "Remark" | "Category" | "Date" | "Time" | "Note" | "Tags"

export type TransactionDraftBaseline = {
  key: string
  currency: string
  date: string
  time: string
  timezone?: string | null
}

export type TransactionDraftEditableValues = {
  remark: string
  remarkUserEdited: boolean
  amount: string
  category: string
  selectedTagIds: string[]
  draftTagNames: string[]
  accountId: string | null
  date: string
  time: string
  note: string
  convertToLocalCurrency: boolean
}

export type TransactionDraftState = TransactionDraftEditableValues & {
  baseline: TransactionDraftBaseline | null
  edits: ReadonlySet<InspectorDraftField>
  tagCreatePending: boolean
  magicStatus: string | null
  magicChangedFields: ReadonlySet<MagicField>
}

export type TransactionDraftAction =
  | {
      type: "reset_inspector"
      tx: TransactionListItem
      timezone?: string | null
    }
  | {
      type: "reset_combine"
      transactions: readonly TransactionListItem[]
      timezone?: string | null
    }
  | {
      type: "edit"
      field: InspectorDraftField
      patch:
        | Partial<TransactionDraftEditableValues>
        | ((
            current: TransactionDraftEditableValues
          ) => Partial<TransactionDraftEditableValues>)
    }
  | {
      type: "set_tag_create_pending"
      pending: boolean
    }
  | {
      type: "magic_start"
    }
  | {
      type: "magic_apply"
      preview: TransactionEnrichmentPreview
      knownTags: readonly TagSummary[]
      timezone?: string | null
    }
  | {
      type: "magic_clear"
    }
  | {
      type: "format_amount"
    }

export function createEmptyDraft(): TransactionDraftState {
  return {
    baseline: null,
    edits: new Set<InspectorDraftField>(),
    remark: "",
    remarkUserEdited: false,
    amount: "",
    category: DEFAULT_CATEGORY,
    selectedTagIds: [],
    draftTagNames: [],
    accountId: null,
    date: "",
    time: "00:00",
    note: "",
    convertToLocalCurrency: false,
    tagCreatePending: false,
    magicStatus: null,
    magicChangedFields: new Set<MagicField>(),
  }
}

export function createInspectorDraft(
  tx: TransactionListItem,
  timezone?: string | null
): TransactionDraftState {
  const date = utcToDateInputValue(tx.occurred_at_utc, timezone)
  const time = utcToTimeInputValue(tx.occurred_at_utc, timezone)
  return {
    baseline: {
      key: getInspectorBaselineKey(tx.updated_at_utc, timezone),
      currency: tx.currency,
      date,
      time,
      timezone,
    },
    edits: new Set<InspectorDraftField>(),
    remark: tx.remark,
    remarkUserEdited: tx.remark_user_edited,
    amount: groupAmountInput(minorToDecimalInput(tx.amount_minor, tx.currency)),
    category: tx.category,
    selectedTagIds: (tx.tags ?? []).map((tag) => tag.id),
    draftTagNames: [],
    accountId: tx.account_id ?? null,
    date,
    time,
    note: tx.note ?? "",
    convertToLocalCurrency: false,
    tagCreatePending: false,
    magicStatus: null,
    magicChangedFields: new Set<MagicField>(),
  }
}

export function createCombineDraft(
  transactions: readonly TransactionListItem[],
  timezone?: string | null
): TransactionDraftState {
  if (transactions.length === 0) {
    return createEmptyDraft()
  }

  const sorted = transactions.toSorted((a, b) =>
    b.occurred_at_utc.localeCompare(a.occurred_at_utc)
  )
  const seenTagIds = new Set<string>()
  const unionTagIds: string[] = []
  for (const tx of sorted) {
    for (const tag of tx.tags ?? []) {
      if (!seenTagIds.has(tag.id)) {
        seenTagIds.add(tag.id)
        unionTagIds.push(tag.id)
      }
    }
  }

  const primary = sorted[0]
  const combinedNotes = sorted
    .map((tx) => tx.note?.trim())
    .filter((note): note is string => Boolean(note))
    .join(" / ")

  return {
    baseline: null,
    edits: new Set<InspectorDraftField>(),
    remark: primary.remark,
    remarkUserEdited: primary.remark_user_edited,
    amount: "",
    category: primary.category,
    selectedTagIds: unionTagIds,
    draftTagNames: [],
    accountId: primary.account_id ?? null,
    date: utcToDateInputValue(primary.occurred_at_utc, timezone),
    time: utcToTimeInputValue(primary.occurred_at_utc, timezone) || "00:00",
    note: combinedNotes,
    convertToLocalCurrency: false,
    tagCreatePending: false,
    magicStatus: null,
    magicChangedFields: new Set<MagicField>(),
  }
}

function mergeEnrichedPreviewTags(
  preview: TransactionEnrichmentPreview,
  currentSelectedTagIds: string[],
  currentDraftTagNames: string[],
  knownTags: readonly TagSummary[]
): {
  nextSelectedTagIds: string[]
  nextDraftTagNames: string[]
  tagsChanged: boolean
} {
  let nextSelected: string[] | null = null
  const selectedSet = new Set(currentSelectedTagIds)
  const knownByLower = new Map<string, TagSummary>()
  const selectedNamesLower = new Set<string>()
  for (const tag of knownTags) {
    const lower = tag.name.trim().toLowerCase()
    knownByLower.set(lower, tag)
    if (selectedSet.has(tag.id)) {
      selectedNamesLower.add(lower)
    }
  }

  for (const matched of preview.existing_tags ?? []) {
    if (!selectedSet.has(matched.id)) {
      selectedSet.add(matched.id)
      nextSelected ??= [...currentSelectedTagIds]
      nextSelected.push(matched.id)
    }
    selectedNamesLower.add(matched.name.trim().toLowerCase())
  }

  const nextDrafts: string[] = []
  const seenDraftLower = new Set<string>()
  for (const rawName of preview.draft_tag_names ?? []) {
    const trimmed = rawName.trim()
    if (!trimmed) continue
    const lower = trimmed.toLowerCase()
    if (seenDraftLower.has(lower)) continue

    const known = knownByLower.get(lower)
    if (known) {
      if (!selectedSet.has(known.id)) {
        selectedSet.add(known.id)
        nextSelected ??= [...currentSelectedTagIds]
        nextSelected.push(known.id)
      }
      continue
    }

    if (selectedNamesLower.has(lower)) continue
    seenDraftLower.add(lower)
    nextDrafts.push(trimmed)
  }

  const selectedChanged = nextSelected !== null
  let draftsChanged = currentDraftTagNames.length !== nextDrafts.length
  if (!draftsChanged && currentDraftTagNames.length > 0) {
    const prevSorted = currentDraftTagNames.toSorted()
    const nextSorted = nextDrafts.toSorted()
    for (let i = 0; i < prevSorted.length; i++) {
      if (prevSorted[i] !== nextSorted[i]) {
        draftsChanged = true
        break
      }
    }
  }

  return {
    nextSelectedTagIds: nextSelected ?? currentSelectedTagIds,
    nextDraftTagNames: draftsChanged ? nextDrafts : currentDraftTagNames,
    tagsChanged: selectedChanged || draftsChanged,
  }
}

function resolveEnrichedDateTimeInputs(
  occurredAtUtc: string | null | undefined,
  timezone: string | null | undefined
): { date: string; time: string } | null {
  if (!occurredAtUtc) return null
  const nextDate = utcToDateInputValue(occurredAtUtc, timezone)
  const nextTime = utcToTimeInputValue(occurredAtUtc, timezone)
  if (!nextDate || !nextTime) return null
  return { date: nextDate, time: nextTime }
}

function applyMagicPreview(
  state: TransactionDraftState,
  preview: TransactionEnrichmentPreview,
  knownTags: readonly TagSummary[],
  timezone?: string | null
): TransactionDraftState {
  const resolvedTimezone =
    timezone !== undefined ? timezone : state.baseline?.timezone
  const dateTime = resolveEnrichedDateTimeInputs(
    preview.occurred_at_utc,
    resolvedTimezone
  )
  const { nextSelectedTagIds, nextDraftTagNames, tagsChanged } =
    mergeEnrichedPreviewTags(
      preview,
      state.selectedTagIds,
      state.draftTagNames,
      knownTags
    )

  const remarkChanged = state.remark.trim() !== preview.remark.trim()
  const nextRemark = preview.remark
  const nextRemarkUserEdited = remarkChanged ? false : state.remarkUserEdited
  const nextCategory = preview.category
  const nextDate = dateTime?.date ?? state.date
  const nextTime = dateTime?.time ?? state.time
  const nextNote = preview.note ?? ""

  const changed = new Set<MagicField>()
  let nextEdits: Set<InspectorDraftField> | null = null
  const markEdited = (field: InspectorDraftField) => {
    if (state.edits.has(field)) return
    nextEdits ??= new Set(state.edits)
    nextEdits.add(field)
  }

  if (remarkChanged) {
    changed.add("Remark")
    markEdited("remark")
  }
  if (state.category !== nextCategory) {
    changed.add("Category")
    markEdited("category")
  }
  if (state.date !== nextDate) {
    changed.add("Date")
    markEdited("date")
  }
  if (state.time !== nextTime) {
    changed.add("Time")
    markEdited("date")
  }
  if (state.note.trim() !== nextNote.trim()) {
    changed.add("Note")
    markEdited("note")
  }
  if (tagsChanged) {
    changed.add("Tags")
    markEdited("tags")
  }

  const magicStatus = changed.size
    ? `Magic updated: ${[...changed].join(", ")}. Review before saving.`
    : "Magic made no changes."

  return {
    ...state,
    edits: nextEdits ?? state.edits,
    remark: nextRemark,
    remarkUserEdited: nextRemarkUserEdited,
    category: nextCategory,
    date: nextDate,
    time: nextTime,
    note: nextNote,
    selectedTagIds: nextSelectedTagIds,
    draftTagNames: nextDraftTagNames,
    magicStatus,
    magicChangedFields: changed,
  }
}

export function transactionDraftReducer(
  state: TransactionDraftState,
  action: TransactionDraftAction
): TransactionDraftState {
  switch (action.type) {
    case "reset_inspector":
      return createInspectorDraft(action.tx, action.timezone)
    case "reset_combine":
      return createCombineDraft(action.transactions, action.timezone)
    case "edit": {
      const patch =
        typeof action.patch === "function" ? action.patch(state) : action.patch
      const alreadyEdited = state.edits.has(action.field)
      const hasValueChange = (
        Object.keys(patch) as (keyof TransactionDraftEditableValues)[]
      ).some((key) => !Object.is(state[key], patch[key]))
      if (alreadyEdited && !hasValueChange) {
        return state
      }
      const nextEdits = alreadyEdited
        ? state.edits
        : new Set([...state.edits, action.field])
      return {
        ...state,
        ...patch,
        edits: nextEdits,
      }
    }
    case "set_tag_create_pending":
      if (state.tagCreatePending === action.pending) return state
      return {
        ...state,
        tagCreatePending: action.pending,
      }
    case "magic_start":
    case "magic_clear":
      if (state.magicStatus === null && state.magicChangedFields.size === 0) {
        return state
      }
      return {
        ...state,
        magicStatus: null,
        magicChangedFields: new Set<MagicField>(),
      }
    case "magic_apply":
      return applyMagicPreview(
        state,
        action.preview,
        action.knownTags,
        action.timezone
      )
    case "format_amount": {
      const formatted = groupAmountInput(state.amount)
      if (formatted === state.amount) return state
      return {
        ...state,
        amount: formatted,
      }
    }
  }
}

export function canStartMagicEnrich(
  state: Pick<TransactionDraftState, "tagCreatePending">,
  {
    isEnriching,
    extraDisabled = false,
  }: { isEnriching: boolean; extraDisabled?: boolean }
): boolean {
  return !state.tagCreatePending && !isEnriching && !extraDisabled
}

export function buildInspectorPatch(
  state: Pick<
    TransactionDraftState,
    | "baseline"
    | "edits"
    | "remark"
    | "remarkUserEdited"
    | "amount"
    | "category"
    | "selectedTagIds"
    | "draftTagNames"
    | "accountId"
    | "date"
    | "time"
    | "note"
    | "convertToLocalCurrency"
  >,
  tx: {
    id: string
    currency: string
    isIncome: boolean
    receivingCurrency: string
    localCurrency: string
  }
): Parameters<typeof updateTransactionApi>[0] {
  const { baseline, edits } = state
  if (!baseline) {
    throw new Error("Transaction draft baseline is missing.")
  }

  const { isIncome, receivingCurrency, localCurrency } = tx
  const saveAmount = edits.has("amount") || state.convertToLocalCurrency
  if (saveAmount && baseline.currency !== tx.currency) {
    throw new Error(
      "The transaction currency changed. Reopen it before editing the amount."
    )
  }
  const targetCurrency = isIncome
    ? receivingCurrency
    : state.convertToLocalCurrency
      ? localCurrency
      : tx.currency
  const saveDate =
    edits.has("date") &&
    (state.date !== baseline.date || state.time !== baseline.time)

  if (saveDate && (!state.date.trim() || !state.time.trim())) {
    throw new Error("Enter the occurred date and time before saving.")
  }

  const saveRemark = edits.has("remark")
  const trimmedRemark = state.remark.trim()
  if (saveRemark && !isIncome && !trimmedRemark) {
    throw new Error("Remark is required.")
  }

  return {
    id: tx.id,
    remark: saveRemark ? trimmedRemark : undefined,
    remark_user_edited: saveRemark ? state.remarkUserEdited : undefined,
    amount_minor: saveAmount
      ? parseDecimalToMinorClient(state.amount, targetCurrency)
      : undefined,
    category: edits.has("category") ? state.category : undefined,
    tag_ids: edits.has("tags") ? state.selectedTagIds : undefined,
    tag_names: edits.has("tags") ? state.draftTagNames : undefined,
    account_id: edits.has("account")
      ? normalizeAccountId(state.accountId)
      : undefined,
    occurred_at_utc: saveDate
      ? dateTimeInputToUtcIso(state.date, state.time, baseline.timezone)
      : undefined,
    note: edits.has("note") ? state.note.trim() || null : undefined,
    convertToLocalCurrency: saveAmount
      ? state.convertToLocalCurrency
      : undefined,
  }
}

export function buildCombinePayload(
  state: Pick<
    TransactionDraftState,
    | "remark"
    | "remarkUserEdited"
    | "category"
    | "selectedTagIds"
    | "draftTagNames"
    | "accountId"
    | "date"
    | "time"
    | "note"
  >,
  transactionIds: readonly string[],
  timezone?: string | null
): Parameters<typeof combineTransactionsApi>[0] {
  const trimmedRemark = state.remark.trim()
  if (!trimmedRemark) {
    throw new Error("Remark is required.")
  }
  if (!state.date.trim()) {
    throw new Error("Transaction date is required.")
  }
  if (!state.time.trim()) {
    throw new Error("Transaction time is required.")
  }

  const occurredAtUtc = dateTimeInputToUtcIso(state.date, state.time, timezone)

  return {
    transactionIds: [...transactionIds],
    remark: trimmedRemark,
    remark_user_edited: state.remarkUserEdited,
    category: state.category,
    tag_ids: state.selectedTagIds,
    tag_names: state.draftTagNames,
    account_id: normalizeAccountId(state.accountId),
    occurred_at_utc: occurredAtUtc,
    note: state.note.trim() || null,
  }
}
