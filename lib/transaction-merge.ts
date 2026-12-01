import type { TransactionListItem } from "./api/types.generated"

export type MergeEligibility = {
  canDuplicate: boolean
  duplicateReason: string | null
  canCombine: boolean
  combineReason: string | null
}

export function getMergeEligibility(
  selected: readonly Pick<
    TransactionListItem,
    "kind" | "currency" | "account_id" | "amount_minor"
  >[]
): MergeEligibility {
  if (selected.length < 2) {
    return {
      canDuplicate: false,
      duplicateReason: "Select exactly 2 transactions to duplicate merge.",
      canCombine: false,
      combineReason: "Select at least 2 transactions to combine.",
    }
  }

  if (selected.some((tx) => tx.kind === "income" || tx.kind === "transfer")) {
    return {
      canDuplicate: false,
      duplicateReason: "Duplicate merge is available for expenses.",
      canCombine: false,
      combineReason: "Combine is available for expenses.",
    }
  }

  const baseCurrency = selected[0].currency
  const baseAccount = selected[0].account_id
  const sameCurrencyAndAccount = selected.every(
    (tx) => tx.currency === baseCurrency && tx.account_id === baseAccount
  )

  if (!sameCurrencyAndAccount) {
    return {
      canDuplicate: false,
      duplicateReason: "Currency and account must match to merge.",
      canCombine: false,
      combineReason: "Currency and account must match to combine.",
    }
  }

  if (selected.length !== 2) {
    return {
      canDuplicate: false,
      duplicateReason: "Select exactly 2 transactions to duplicate merge.",
      canCombine: true,
      combineReason: null,
    }
  }

  const sameAmount = selected[0].amount_minor === selected[1].amount_minor
  if (!sameAmount) {
    return {
      canDuplicate: false,
      duplicateReason: "Amounts must match for duplicate merge.",
      canCombine: true,
      combineReason: null,
    }
  }

  return {
    canDuplicate: true,
    duplicateReason: null,
    canCombine: true,
    combineReason: null,
  }
}
