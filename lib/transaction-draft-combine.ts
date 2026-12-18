import type { combineTransactionsApi } from "./api/transactions"
import type {
  AccountOption,
  TransactionListItem,
  TransactionTagItem,
} from "./api/types.generated"
import {
  dateTimeInputToUtcIso,
  utcToDateInputValue,
  utcToTimeInputValue,
} from "./format"
import {
  createEmptyDraft,
  type InspectorDraftField,
  type MagicField,
  normalizeAccountId,
  type TransactionDraftState,
} from "./transaction-draft-types"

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

export function collectUnionTags(
  transactions: readonly { tags: readonly TransactionTagItem[] }[]
): { tagIds: string[]; options: TransactionTagItem[] } {
  const seen = new Set<string>()
  const tagIds: string[] = []
  const options: TransactionTagItem[] = []
  for (const tx of transactions) {
    for (const tag of tx.tags) {
      if (!seen.has(tag.id)) {
        seen.add(tag.id)
        tagIds.push(tag.id)
        options.push({ id: tag.id, name: tag.name })
      }
    }
  }
  return { tagIds, options }
}

function collectConfirmedAccountIds(
  transactions: readonly TransactionListItem[],
  accounts: readonly AccountOption[]
): Set<string> {
  const statusById = new Map(
    accounts.map((account) => [account.id, account.status])
  )
  const confirmedIds = new Set<string>()
  for (const tx of transactions) {
    if (tx.account_id && statusById.get(tx.account_id) === "confirmed") {
      confirmedIds.add(tx.account_id)
    }
  }
  return confirmedIds
}

function resolveCombineAccountId(
  transactions: readonly TransactionListItem[],
  primary: TransactionListItem,
  accounts?: readonly AccountOption[]
): string | null {
  if (!accounts?.length) return primary.account_id ?? null
  const confirmedIds = collectConfirmedAccountIds(transactions, accounts)
  return confirmedIds.size === 1
    ? [...confirmedIds][0]
    : (primary.account_id ?? null)
}

export function createCombineDraft(
  transactions: readonly TransactionListItem[],
  timezone?: string | null,
  accounts?: readonly AccountOption[]
): TransactionDraftState {
  if (transactions.length === 0) {
    return createEmptyDraft()
  }

  const sorted = transactions.toSorted((a, b) =>
    b.occurred_at_utc.localeCompare(a.occurred_at_utc)
  )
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
    selectedTagIds: collectUnionTags(sorted).tagIds,
    draftTagNames: [],
    accountId: resolveCombineAccountId(transactions, primary, accounts),
    date: utcToDateInputValue(primary.occurred_at_utc, timezone),
    time: utcToTimeInputValue(primary.occurred_at_utc, timezone) || "00:00",
    note: combinedNotes,
    convertToLocalCurrency: false,
    tagCreatePending: false,
    magicStatus: null,
    magicChangedFields: new Set<MagicField>(),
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
  timezone?: string | null,
  expectedUpdatedAt?: Record<string, string>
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
    ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}),
  }
}
