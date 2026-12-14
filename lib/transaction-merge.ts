import type { TransactionListItem } from "./api/types.generated"

type MergeEligibility = {
  canDuplicate: boolean
  duplicateReason: string | null
  canCombine: boolean
  combineReason: string | null
  accountsDiffer: boolean
}

type MergeCandidate = Pick<
  TransactionListItem,
  "kind" | "currency" | "account_id" | "amount_minor"
>

function buildEligibility(
  canDuplicate: boolean,
  duplicateReason: string | null,
  canCombine: boolean,
  combineReason: string | null,
  accountsDiffer: boolean
): MergeEligibility {
  return {
    canDuplicate,
    duplicateReason,
    canCombine,
    combineReason,
    accountsDiffer,
  }
}

function hasDifferingAccounts(selected: readonly MergeCandidate[]): boolean {
  return new Set(selected.map((tx) => tx.account_id)).size > 1
}

function buildPostCurrencyEligibility(
  selected: readonly MergeCandidate[],
  accountsDiffer: boolean
): MergeEligibility {
  if (selected.length !== 2) {
    return buildEligibility(
      false,
      "Select exactly 2 transactions to duplicate merge.",
      true,
      null,
      accountsDiffer
    )
  }
  if (selected[0].amount_minor !== selected[1].amount_minor) {
    return buildEligibility(
      false,
      "Amounts must match for duplicate merge.",
      true,
      null,
      accountsDiffer
    )
  }
  return buildEligibility(true, null, true, null, accountsDiffer)
}

export function getMergeEligibility(
  selected: readonly MergeCandidate[]
): MergeEligibility {
  const accountsDiffer = hasDifferingAccounts(selected)
  if (selected.length < 2) {
    return buildEligibility(
      false,
      "Select exactly 2 transactions to duplicate merge.",
      false,
      "Select at least 2 transactions to combine.",
      accountsDiffer
    )
  }

  if (selected.some((tx) => tx.kind === "income" || tx.kind === "transfer")) {
    return buildEligibility(
      false,
      "Duplicate merge is available for expenses.",
      false,
      "Combine is available for expenses.",
      accountsDiffer
    )
  }

  const { currency: baseCurrency } = selected[0]
  if (!selected.every((tx) => tx.currency === baseCurrency)) {
    return buildEligibility(
      false,
      "Currencies must match to merge.",
      false,
      "Currencies must match to combine.",
      accountsDiffer
    )
  }

  return buildPostCurrencyEligibility(selected, accountsDiffer)
}
