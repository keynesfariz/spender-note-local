import { create } from "zustand"

import type { ManualMergeMode } from "@/components/transactions/manual-merge-dialog"
import type { TransactionListItem } from "@/lib/api/types.generated"

export type TransactionMergeMode = ManualMergeMode | null

export function selectSelectedTransactions(
  transactions: readonly TransactionListItem[],
  selectedIds: readonly string[]
): TransactionListItem[] {
  if (selectedIds.length === 0) return []
  const idSet = new Set(selectedIds)
  return transactions.filter((tx) => idSet.has(tx.id))
}

type TransactionLedgerState = {
  selectedIds: string[]
  searchResetKey: number
  deleteDialogOpen: boolean
  mergeMode: TransactionMergeMode

  toggleRow: (id: string, checked: boolean) => void
  toggleSelectAll: (ids: string[], checked: boolean) => void
  clearSelection: () => void
  setDeleteDialogOpen: (open: boolean) => void
  setMergeMode: (mode: TransactionMergeMode) => void
  bumpSearchResetKey: () => void
  resetLedgerUI: () => void
}

export const useTransactionLedgerStore = create<TransactionLedgerState>(
  (set) => ({
    selectedIds: [],
    searchResetKey: 0,
    deleteDialogOpen: false,
    mergeMode: null,

    toggleRow: (id, checked) =>
      set((state) => {
        if (checked) {
          return state.selectedIds.includes(id)
            ? state
            : { selectedIds: [...state.selectedIds, id] }
        }
        if (!state.selectedIds.includes(id)) return state
        return {
          selectedIds: state.selectedIds.filter((existing) => existing !== id),
        }
      }),

    toggleSelectAll: (ids, checked) =>
      set((state) => {
        if (!checked && state.selectedIds.length === 0) return state
        return { selectedIds: checked ? ids : [] }
      }),

    clearSelection: () =>
      set((state) => (state.selectedIds.length === 0 ? state : { selectedIds: [] })),

    setDeleteDialogOpen: (open) => set({ deleteDialogOpen: open }),

    setMergeMode: (mode) => set({ mergeMode: mode }),

    bumpSearchResetKey: () =>
      set((state) => ({ searchResetKey: state.searchResetKey + 1 })),

    resetLedgerUI: () =>
      set({
        selectedIds: [],
        deleteDialogOpen: false,
        mergeMode: null,
      }),
  })
)
