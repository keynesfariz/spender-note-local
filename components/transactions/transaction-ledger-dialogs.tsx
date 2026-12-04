"use client"

import dynamic from "next/dynamic"

import { TriageUndoToast } from "@/components/transactions/triage-undo-toast"
import type { TransferTarget } from "@/components/transfer/transfer-draft"
import { useHasOpened } from "@/hooks/use-has-opened"
import type { useTransactionReview } from "@/hooks/use-transaction-review"
import type { ActiveTriageUndo } from "@/hooks/use-triage-verdict"
import type {
  AccountOption,
  TransactionListItem,
} from "@/lib/api/types.generated"
import { useTransactionLedgerStore } from "@/stores/transaction-ledger-store"

const TransferFormDialog = dynamic(() =>
  import("@/components/transfer/transfer-form-dialog").then(
    (mod) => mod.TransferFormDialog
  )
)

const AddTransactionDialog = dynamic(() =>
  import("@/components/transactions/add-transaction-dialog").then(
    (mod) => mod.AddTransactionDialog
  )
)

const ManualMergeDialog = dynamic(() =>
  import("@/components/transactions/manual-merge-dialog").then(
    (mod) => mod.ManualMergeDialog
  )
)

const TransactionInspectorDrawer = dynamic(() =>
  import("@/components/transactions/transaction-inspector-drawer").then(
    (mod) => mod.TransactionInspectorDrawer
  )
)

export function preloadAddTransactionDialog() {
  void import("@/components/transactions/add-transaction-dialog").catch(
    () => {}
  )
}

const EMPTY_TRANSACTIONS: TransactionListItem[] = []

type TransactionLedgerDialogsProps = {
  accounts: AccountOption[]
  currency: string
  timezone: string | null | undefined
  addDialogOpen: boolean
  onAddDialogOpenChange: (open: boolean) => void
  transferTargets: TransferTarget[]
  onCloseTransfer: () => void
  selectedTransactions: TransactionListItem[]
  review: ReturnType<typeof useTransactionReview>
  activeUndo: ActiveTriageUndo | null
  isUndoing: boolean
  isVerdictPending: boolean
  undoError: string | null
  onUndoVerdict: (undoPayload: ActiveTriageUndo["verdict"]["undoPayload"]) => void
  onClearActiveUndo: () => void
}

export function TransactionLedgerDialogs({
  accounts,
  currency,
  timezone,
  addDialogOpen,
  onAddDialogOpenChange,
  transferTargets,
  onCloseTransfer,
  selectedTransactions,
  review,
  activeUndo,
  isUndoing,
  isVerdictPending,
  undoError,
  onUndoVerdict,
  onClearActiveUndo,
}: TransactionLedgerDialogsProps) {
  const mergeMode = useTransactionLedgerStore((s) => s.mergeMode)
  const setMergeMode = useTransactionLedgerStore((s) => s.setMergeMode)
  const clearSelection = useTransactionLedgerStore((s) => s.clearSelection)

  const hasOpenedAddDialog = useHasOpened(addDialogOpen)
  const hasOpenedMergeDialog = useHasOpened(mergeMode !== null)
  const hasOpenedInspector = useHasOpened(review.transactionId !== null)

  return (
    <>
      {transferTargets.length > 0 && (
        <TransferFormDialog
          targets={transferTargets}
          timezone={timezone}
          onClose={onCloseTransfer}
          onSuccess={() => {
            clearSelection()
            onClearActiveUndo()
          }}
        />
      )}

      {hasOpenedMergeDialog && (
        <ManualMergeDialog
          mode={mergeMode}
          transactions={mergeMode ? selectedTransactions : EMPTY_TRANSACTIONS}
          accounts={accounts}
          timezone={timezone}
          onClose={() => setMergeMode(null)}
          onSuccess={() => {
            clearSelection()
            onClearActiveUndo()
          }}
        />
      )}

      {hasOpenedInspector && (
        <TransactionInspectorDrawer
          review={review}
          accounts={accounts}
          localCurrency={currency}
          timezone={timezone}
          onTransactionMutated={onClearActiveUndo}
        />
      )}

      {hasOpenedAddDialog && (
        <AddTransactionDialog
          open={addDialogOpen}
          onOpenChange={onAddDialogOpenChange}
          accounts={accounts}
          currency={currency}
          timezone={timezone}
        />
      )}

      {activeUndo && (
        <TriageUndoToast
          key={activeUndo.key}
          verdict={activeUndo.verdict}
          action={activeUndo.action}
          isUndoing={isUndoing}
          isVerdictPending={isVerdictPending}
          undoError={undoError}
          onUndo={() => onUndoVerdict(activeUndo.verdict.undoPayload)}
          onDismiss={onClearActiveUndo}
        />
      )}
    </>
  )
}
