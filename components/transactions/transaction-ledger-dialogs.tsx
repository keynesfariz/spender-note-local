"use client"

import dynamic from "next/dynamic"

import type { ManualMergeMode } from "@/components/transactions/manual-merge-dialog"
import { TriageUndoToast } from "@/components/transactions/triage-undo-toast"
import type { TransferTarget } from "@/components/transfer/transfer-draft"
import { useHasOpened } from "@/hooks/use-has-opened"
import type { useTransactionReview } from "@/hooks/use-transaction-review"
import type { ActiveTriageUndo } from "@/hooks/use-triage-verdict"
import type {
  AccountOption,
  TransactionListItem,
} from "@/lib/api/types.generated"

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
  mergeMode: ManualMergeMode | null
  onCloseMerge: () => void
  selectedTransactions: TransactionListItem[]
  onClearSelection: () => void
  review: ReturnType<typeof useTransactionReview>
  activeUndo: ActiveTriageUndo | null
  isUndoing: boolean
  isVerdictPending: boolean
  undoError: string | null
  onUndoVerdict: (
    undoPayload: ActiveTriageUndo["verdict"]["undoPayload"]
  ) => void
  onClearActiveUndo: () => void
}

function TransferAndMergeDialogs({
  accounts,
  timezone,
  transferTargets,
  onCloseTransfer,
  mergeMode,
  onCloseMerge,
  selectedTransactions,
  onSuccess,
}: {
  accounts: AccountOption[]
  timezone: string | null | undefined
  transferTargets: TransferTarget[]
  onCloseTransfer: () => void
  mergeMode: ManualMergeMode | null
  onCloseMerge: () => void
  selectedTransactions: TransactionListItem[]
  onSuccess: () => void
}) {
  const hasOpenedMergeDialog = useHasOpened(mergeMode !== null)

  return (
    <>
      {transferTargets.length > 0 && (
        <TransferFormDialog
          targets={transferTargets}
          timezone={timezone}
          onClose={onCloseTransfer}
          onSuccess={onSuccess}
        />
      )}

      {hasOpenedMergeDialog && (
        <ManualMergeDialog
          mode={mergeMode}
          transactions={mergeMode ? selectedTransactions : EMPTY_TRANSACTIONS}
          accounts={accounts}
          timezone={timezone}
          onClose={onCloseMerge}
          onSuccess={onSuccess}
        />
      )}
    </>
  )
}

export function TransactionLedgerDialogs({
  accounts,
  currency,
  timezone,
  addDialogOpen,
  onAddDialogOpenChange,
  transferTargets,
  onCloseTransfer,
  mergeMode,
  onCloseMerge,
  selectedTransactions,
  onClearSelection,
  review,
  activeUndo,
  isUndoing,
  isVerdictPending,
  undoError,
  onUndoVerdict,
  onClearActiveUndo,
}: TransactionLedgerDialogsProps) {
  const hasOpenedAddDialog = useHasOpened(addDialogOpen)
  const hasOpenedInspector = useHasOpened(review.transactionId !== null)

  function handleSelectionMutationSuccess() {
    onClearSelection()
    onClearActiveUndo()
  }

  return (
    <>
      <TransferAndMergeDialogs
        accounts={accounts}
        timezone={timezone}
        transferTargets={transferTargets}
        onCloseTransfer={onCloseTransfer}
        mergeMode={mergeMode}
        onCloseMerge={onCloseMerge}
        selectedTransactions={selectedTransactions}
        onSuccess={handleSelectionMutationSuccess}
      />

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
