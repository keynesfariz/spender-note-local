import type { updateTransactionApi } from "./api/transactions"
import type { TransactionListItem } from "./api/types.generated"
import {
  dateTimeInputToUtcIso,
  utcToDateInputValue,
  utcToTimeInputValue,
} from "./format"
import {
  minorToFormattedInput,
  parseFormattedAmountToMinor,
  type NumberFormatConfig,
} from "./number-format"
import {
  buildCombinePayload,
  createCombineDraft,
  getPrimaryCombineTransaction,
} from "./transaction-draft-combine"
import {
  applyMagicPreview,
  canStartMagicEnrich,
  clearMagicState,
} from "./transaction-draft-magic"
import {
  createEmptyDraft,
  type InspectorDraftField,
  type MagicField,
  normalizeAccountId,
  type TransactionDraftAction,
  type TransactionDraftBaseline,
  type TransactionDraftEditableValues,
  type TransactionDraftState,
  UNASSIGNED_ACCOUNT,
} from "./transaction-draft-types"

export {
  buildCombinePayload,
  canStartMagicEnrich,
  createCombineDraft,
  createEmptyDraft,
  getPrimaryCombineTransaction,
  type InspectorDraftField,
  type MagicField,
  normalizeAccountId,
  type TransactionDraftEditableValues,
  type TransactionDraftState,
  UNASSIGNED_ACCOUNT,
}

export function getInspectorBaselineKey(
  updatedAtUtc: string,
  timezone: string | null | undefined,
  numberFormat: NumberFormatConfig
): string {
  return `${updatedAtUtc}|${timezone ?? ""}|${numberFormat.thousandSeparator}|${numberFormat.decimalSeparator}`
}

export function shouldSyncInspectorDraft(
  state: Pick<TransactionDraftState, "baseline" | "edits">,
  sourceKey: string,
  { isEnriching }: { isEnriching: boolean }
): boolean {
  return (
    state.edits.size === 0 && !isEnriching && state.baseline?.key !== sourceKey
  )
}

export function createInspectorDraft(
  tx: TransactionListItem,
  timezone: string | null | undefined,
  numberFormat: NumberFormatConfig
): TransactionDraftState {
  const date = utcToDateInputValue(tx.occurred_at_utc, timezone)
  const time = utcToTimeInputValue(tx.occurred_at_utc, timezone)
  return {
    baseline: {
      key: getInspectorBaselineKey(tx.updated_at_utc, timezone, numberFormat),
      currency: tx.currency,
      date,
      time,
      timezone,
    },
    edits: new Set<InspectorDraftField>(),
    remark: tx.remark,
    remarkUserEdited: tx.remark_user_edited,
    amount: minorToFormattedInput(tx.amount_minor, tx.currency, numberFormat),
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

function applyDraftEdit(
  state: TransactionDraftState,
  field: InspectorDraftField,
  patchInput:
    | Partial<TransactionDraftEditableValues>
    | ((
        current: TransactionDraftEditableValues
      ) => Partial<TransactionDraftEditableValues>)
): TransactionDraftState {
  const patch =
    typeof patchInput === "function" ? patchInput(state) : patchInput
  const alreadyEdited = state.edits.has(field)
  const hasValueChange = (
    Object.keys(patch) as (keyof TransactionDraftEditableValues)[]
  ).some((key) => !Object.is(state[key], patch[key]))
  if (alreadyEdited && !hasValueChange) {
    return state
  }
  const nextEdits = alreadyEdited
    ? state.edits
    : new Set([...state.edits, field])
  return {
    ...state,
    ...patch,
    edits: nextEdits,
  }
}

function setTagCreatePending(
  state: TransactionDraftState,
  pending: boolean
): TransactionDraftState {
  return state.tagCreatePending === pending
    ? state
    : { ...state, tagCreatePending: pending }
}

type DraftActionHandlers = {
  [K in TransactionDraftAction["type"]]: (
    state: TransactionDraftState,
    action: Extract<TransactionDraftAction, { type: K }>
  ) => TransactionDraftState
}

const DRAFT_ACTION_HANDLERS: DraftActionHandlers = {
  reset_inspector: (_state, action) =>
    createInspectorDraft(action.tx, action.timezone, action.numberFormat),
  reset_combine: (_state, action) =>
    createCombineDraft(action.transactions, action.timezone, action.accounts),
  edit: (state, action) => applyDraftEdit(state, action.field, action.patch),
  set_tag_create_pending: (state, action) =>
    setTagCreatePending(state, action.pending),
  magic_start: (state) => clearMagicState(state),
  magic_clear: (state) => clearMagicState(state),
  magic_apply: (state, action) =>
    applyMagicPreview(
      state,
      action.preview,
      action.knownTags,
      action.timezone
    ),
}

export function transactionDraftReducer(
  state: TransactionDraftState,
  action: TransactionDraftAction
): TransactionDraftState {
  const handler = DRAFT_ACTION_HANDLERS[action.type] as (
    current: TransactionDraftState,
    act: TransactionDraftAction
  ) => TransactionDraftState
  return handler(state, action)
}

type InspectorPatchState = Pick<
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
>

type InspectorPatchTx = {
  id: string
  currency: string
  isIncome: boolean
  receivingCurrency: string
  localCurrency: string
}

function resolveTargetCurrency(
  tx: InspectorPatchTx,
  convertToLocalCurrency: boolean
): string {
  if (tx.isIncome) return tx.receivingCurrency
  return convertToLocalCurrency ? tx.localCurrency : tx.currency
}

function resolveInspectorAmountPatch(
  state: InspectorPatchState,
  baseline: TransactionDraftBaseline,
  tx: InspectorPatchTx,
  numberFormat: NumberFormatConfig
): { amount_minor?: number; convertToLocalCurrency?: boolean } {
  if (!state.edits.has("amount") && !state.convertToLocalCurrency) return {}
  if (baseline.currency !== tx.currency) {
    throw new Error(
      "The transaction currency changed. Reopen it before editing the amount."
    )
  }
  const targetCurrency = resolveTargetCurrency(tx, state.convertToLocalCurrency)
  return {
    amount_minor: parseFormattedAmountToMinor(
      state.amount,
      targetCurrency,
      numberFormat,
      { requirePositive: true }
    ),
    convertToLocalCurrency: state.convertToLocalCurrency,
  }
}

function resolveInspectorOccurredAt(
  state: InspectorPatchState,
  baseline: TransactionDraftBaseline
): string | undefined {
  const saveDate =
    state.edits.has("date") &&
    (state.date !== baseline.date || state.time !== baseline.time)
  if (!saveDate) return undefined
  if (!state.date.trim() || !state.time.trim()) {
    throw new Error("Enter the occurred date and time before saving.")
  }
  return dateTimeInputToUtcIso(state.date, state.time, baseline.timezone)
}

function resolveInspectorRemarkPatch(
  state: InspectorPatchState,
  isIncome: boolean
): { remark?: string; remark_user_edited?: boolean } {
  if (!state.edits.has("remark")) return {}
  const trimmedRemark = state.remark.trim()
  if (!isIncome && !trimmedRemark) {
    throw new Error("Remark is required.")
  }
  return {
    remark: trimmedRemark,
    remark_user_edited: state.remarkUserEdited,
  }
}

export function buildInspectorPatch(
  state: InspectorPatchState,
  tx: InspectorPatchTx,
  numberFormat: NumberFormatConfig
): Parameters<typeof updateTransactionApi>[0] {
  const { baseline, edits } = state
  if (!baseline) {
    throw new Error("Transaction draft baseline is missing.")
  }

  const whenEdited = <T>(field: InspectorDraftField, value: () => T) =>
    edits.has(field) ? value() : undefined

  return {
    id: tx.id,
    ...resolveInspectorRemarkPatch(state, tx.isIncome),
    ...resolveInspectorAmountPatch(state, baseline, tx, numberFormat),
    category: whenEdited("category", () => state.category),
    tag_ids: whenEdited("tags", () => state.selectedTagIds),
    tag_names: whenEdited("tags", () => state.draftTagNames),
    account_id: whenEdited("account", () =>
      normalizeAccountId(state.accountId)
    ),
    occurred_at_utc: resolveInspectorOccurredAt(state, baseline),
    note: whenEdited("note", () => state.note.trim() || null),
  }
}
