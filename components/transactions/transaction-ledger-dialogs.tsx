"use client"

import dynamic from "next/dynamic"
import { useState } from "react"

import { TriageUndoToast } from "@/components/transactions/triage-undo-toast"
import type {
  MergeDialogSession,
  TransactionDialogSession,
} from "@/components/transactions/transactions-view-hooks"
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

const BulkEditTransactionsDialog = dynamic(() =>
  import("@/components/transactions/bulk-edit-transactions-dialog").then(
    (mod) => mod.BulkEditTransactionsDialog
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
  mergeSession: MergeDialogSession<TransactionListItem> | null
  onCloseMerge: () => void
  bulkEditSession: TransactionDialogSession<TransactionListItem> | null
  onCloseBulkEdit: () => void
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

type TransferAndMergeDialogsProps = {
  accounts: AccountOption[]
  timezone: string | null | undefined
  transferTargets: TransferTarget[]
  onCloseTransfer: () => void
  mergeSession: MergeDialogSession<TransactionListItem> | null
  onCloseMerge: () => void
  bulkEditSession: TransactionDialogSession<TransactionListItem> | null
  onCloseBulkEdit: () => void
  onSuccess: () => void
}

function TransferDialogHost({
  transferTargets,
  timezone,
  onCloseTransfer,
  onSuccess,
}: Pick<
  TransferAndMergeDialogsProps,
  "transferTargets" | "timezone" | "onCloseTransfer" | "onSuccess"
>) {
  if (transferTargets.length === 0) return null
  return (
    <TransferFormDialog
      targets={transferTargets}
      timezone={timezone}
      onClose={onCloseTransfer}
      onSuccess={onSuccess}
    />
  )
}

function useRetainedSessionKey<S extends { key: number } | null>(
  session: S
): number {
  const [retainedKey, setRetainedKey] = useState(0)
  const sessionKey = session ? session.key : retainedKey
  if (sessionKey !== retainedKey) setRetainedKey(sessionKey)
  return sessionKey
}

function resolveMergeSessionProps(
  session: MergeDialogSession<TransactionListItem> | null
) {
  return session
    ? {
        mode: session.mode,
        transactions: session.transactions,
        sessionKey: session.key,
      }
    : { mode: null, transactions: EMPTY_TRANSACTIONS, sessionKey: undefined }
}

function MergeDialogHost({
  mergeSession,
  accounts,
  timezone,
  onCloseMerge,
  onSuccess,
}: Pick<
  TransferAndMergeDialogsProps,
  "mergeSession" | "accounts" | "timezone" | "onCloseMerge" | "onSuccess"
>) {
  const retainedKey = useRetainedSessionKey(mergeSession)
  const hasOpened = useHasOpened(mergeSession !== null)
  if (!hasOpened) return null
  const sessionProps = resolveMergeSessionProps(mergeSession)
  return (
    <ManualMergeDialog
      key={retainedKey}
      mode={sessionProps.mode}
      transactions={sessionProps.transactions}
      accounts={accounts}
      timezone={timezone}
      onClose={onCloseMerge}
      onSuccess={onSuccess}
    />
  )
}

function resolveBulkSessionProps(
  session: TransactionDialogSession<TransactionListItem> | null,
  retainedKey: number
) {
  return session
    ? {
        open: true,
        sessionKey: session.key,
        transactions: session.transactions,
      }
    : { open: false, sessionKey: retainedKey, transactions: EMPTY_TRANSACTIONS }
}

function BulkEditDialogHost({
  bulkEditSession,
  accounts,
  onCloseBulkEdit,
  onSuccess,
}: Pick<
  TransferAndMergeDialogsProps,
  "bulkEditSession" | "accounts" | "onCloseBulkEdit" | "onSuccess"
>) {
  const retainedKey = useRetainedSessionKey(bulkEditSession)
  const hasOpened = useHasOpened(bulkEditSession !== null)
  if (!hasOpened) return null
  const sessionProps = resolveBulkSessionProps(bulkEditSession, retainedKey)
  return (
    <BulkEditTransactionsDialog
      key={sessionProps.sessionKey}
      open={sessionProps.open}
      sessionKey={sessionProps.sessionKey}
      transactions={sessionProps.transactions}
      accounts={accounts}
      onClose={onCloseBulkEdit}
      onSuccess={onSuccess}
    />
  )
}

function TransferAndMergeDialogs(props: TransferAndMergeDialogsProps) {
  return (
    <>
      <TransferDialogHost {...props} />
      <MergeDialogHost {...props} />
      <BulkEditDialogHost {...props} />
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
  mergeSession,
  onCloseMerge,
  bulkEditSession,
  onCloseBulkEdit,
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
        mergeSession={mergeSession}
        onCloseMerge={onCloseMerge}
        bulkEditSession={bulkEditSession}
        onCloseBulkEdit={onCloseBulkEdit}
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
