import { type TransactionListItem } from "@/lib/api/types.generated"
import {
  getPrimaryCombineTransaction,
  normalizeAccountId,
  UNASSIGNED_ACCOUNT,
} from "@/lib/transaction-draft"

export type ManualMergeMode = "duplicate" | "combine"

export function getMergeDialogCopy(
  mode: ManualMergeMode | null,
  count: number,
  isPending: boolean
) {
  if (mode === "duplicate") {
    return {
      title: "Duplicate merge",
      description:
        "Choose which transaction to keep. The other transaction will be deleted, and all linked emails from both will stay attached.",
      submitLabel: isPending ? "Merging..." : "Merge duplicate",
    }
  }
  return {
    title: "Combine transactions",
    description: `Combining ${count} transactions into one entry with their summed amount and all linked emails preserved.`,
    submitLabel: isPending ? "Combining..." : "Combine transactions",
  }
}

export type DuplicateMergePayload = {
  keepTransactionId: string
  dropTransactionId: string
  account_id?: string | null
}

function withSurvivingAccount(
  payload: DuplicateMergePayload,
  survivingAccountId: string | null,
  keepAccountId: string | null,
  accountsDiffer: boolean
): DuplicateMergePayload {
  return accountsDiffer || survivingAccountId !== keepAccountId
    ? { ...payload, account_id: survivingAccountId }
    : payload
}

export function resolveSyncedAccountValue(
  keepTx: TransactionListItem | undefined
): string {
  return keepTx?.account_id ?? UNASSIGNED_ACCOUNT
}

export function resolveDuplicateMergePayload(
  transactions: TransactionListItem[],
  keepId: string,
  survivingAccountValue?: string,
  accountsDiffer = false
): DuplicateMergePayload {
  if (transactions.length !== 2 || !keepId) {
    throw new Error("Choose which transaction to keep.")
  }
  const dropTx = transactions.find((tx) => tx.id !== keepId)
  if (!dropTx) {
    throw new Error("Could not determine the duplicate transaction to remove.")
  }
  const payload: DuplicateMergePayload = {
    keepTransactionId: keepId,
    dropTransactionId: dropTx.id,
  }
  if (survivingAccountValue === undefined) return payload
  const keepTx = transactions.find((tx) => tx.id === keepId)
  return withSurvivingAccount(
    payload,
    normalizeAccountId(survivingAccountValue),
    keepTx?.account_id ?? null,
    accountsDiffer
  )
}

function hasRequiredCombineFields(
  remark: string,
  date: string,
  time: string
): boolean {
  return Boolean(remark.trim() && date.trim() && time.trim())
}

function canSubmitCombine({
  transactionCount,
  tagCreatePending,
  isEnriching,
  remark,
  date,
  time,
}: {
  transactionCount: number
  tagCreatePending: boolean
  isEnriching: boolean
  remark: string
  date: string
  time: string
}): boolean {
  if (transactionCount < 2 || tagCreatePending || isEnriching) return false
  return hasRequiredCombineFields(remark, date, time)
}

export function canSubmitMerge({
  mode,
  keepId,
  transactionCount,
  remark,
  date,
  time,
  isPending,
  tagCreatePending,
  isEnriching,
}: {
  mode: ManualMergeMode | null
  keepId: string
  transactionCount: number
  remark: string
  date: string
  time: string
  isPending: boolean
  tagCreatePending: boolean
  isEnriching: boolean
}): boolean {
  if (isPending) return false
  if (mode === "duplicate") {
    return Boolean(keepId) && transactionCount === 2
  }
  return canSubmitCombine({
    transactionCount,
    tagCreatePending,
    isEnriching,
    remark,
    date,
    time,
  })
}

export function isRemarkUserEdited(
  primaryTransaction: TransactionListItem | undefined,
  value: string
): boolean {
  return (
    Boolean(primaryTransaction?.remark_user_edited) ||
    value.trim() !== (primaryTransaction?.remark ?? "").trim()
  )
}

export function getCombineResetTransactions(
  isCombine: boolean,
  selectionKey: string | null,
  transactions: TransactionListItem[]
): TransactionListItem[] {
  return isCombine && selectionKey ? transactions : []
}

export function isSubmitBlocked(
  isEnriching: boolean,
  isPending: boolean,
  tagCreatePending: boolean
): boolean {
  return isEnriching || isPending || tagCreatePending
}

export function buildSelectionKey(
  mode: ManualMergeMode | null,
  transactions: TransactionListItem[]
): string | null {
  if (!mode || transactions.length < 2) return null
  const ids = transactions
    .map((tx) => tx.id)
    .sort()
    .join(",")
  return `${mode}:${ids}`
}

export function deriveCombineSummary(
  isCombine: boolean,
  transactions: TransactionListItem[]
) {
  return {
    primaryTransaction: isCombine
      ? getPrimaryCombineTransaction(transactions)
      : undefined,
    hasSourceEmails:
      isCombine && transactions.some((tx) => tx.sourceCount > 0),
    summedAmount: transactions.reduce((sum, tx) => sum + tx.amount_minor, 0),
    sharedCurrency: transactions[0]?.currency ?? "USD",
  }
}
