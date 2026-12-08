import type { TransactionListItem } from "./api/types.generated"

type MergeEligibility = {
  canDuplicate: boolean
  duplicateReason: string | null
  canCombine: boolean
  combineReason: string | null
}

function buildEligibility(
  canDuplicate: boolean,
  duplicateReason: string | null,
  canCombine: boolean,
  combineReason: string | null
): MergeEligibility {
  return { canDuplicate, duplicateReason, canCombine, combineReason }
}

export function getMergeEligibility(
  selected: readonly Pick<
    TransactionListItem,
    "kind" | "currency" | "account_id" | "amount_minor"
  >[]
): MergeEligibility {
  if (selected.length < 2) {
    return buildEligibility(
      false,
      "Select exactly 2 transactions to duplicate merge.",
      false,
      "Select at least 2 transactions to combine."
    )
  }

  if (selected.some((tx) => tx.kind === "income" || tx.kind === "transfer")) {
    return buildEligibility(
      false,
      "Duplicate merge is available for expenses.",
      false,
      "Combine is available for expenses."
    )
  }

  const { currency: baseCurrency, account_id: baseAccount } = selected[0]
  if (!selected.every((tx) => tx.currency === baseCurrency && tx.account_id === baseAccount)) {
    return buildEligibility(
      false,
      "Currency and account must match to merge.",
      false,
      "Currency and account must match to combine."
    )
  }

  if (selected.length !== 2) {
    return buildEligibility(false, "Select exactly 2 transactions to duplicate merge.", true, null)
  }

  if (selected[0].amount_minor !== selected[1].amount_minor) {
    return buildEligibility(false, "Amounts must match for duplicate merge.", true, null)
  }

  return buildEligibility(true, null, true, null)
}
