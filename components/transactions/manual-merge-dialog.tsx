"use client"

import { DuplicateTransactionPicker } from "./duplicate-transaction-picker"
import {
  CombineTransactionsBody,
  type CombineTransactionsBodyProps,
} from "./manual-merge-combine-body"
import {
  buildSelectionKey,
  canSubmitMerge,
  deriveCombineSummary,
  getMergeDialogCopy,
  resolveDuplicateMergePayload,
  type ManualMergeMode,
} from "./manual-merge-helpers"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState, type SubmitEvent } from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useTransactionDraft } from "@/hooks/use-transaction-draft"
import {
  combineTransactionsApi,
  duplicateMergeTransactionsApi,
  invalidateTransactionRelatedQueries,
} from "@/lib/api/transactions"
import {
  type AccountOption,
  type TransactionListItem,
} from "@/lib/api/types.generated"
import { getErrorMessage } from "@/lib/errors"
import { buildCombinePayload } from "@/lib/transaction-draft"

export type { ManualMergeMode }

function useManualMergeMutations({
  onSuccess,
  onClose,
  onError,
}: {
  onSuccess: () => void
  onClose: () => void
  onError: (message: string) => void
}) {
  const queryClient = useQueryClient()
  const handleMutationSuccess = () => {
    invalidateTransactionRelatedQueries(queryClient)
    onSuccess()
    onClose()
  }

  const duplicateMutation = useMutation({
    mutationFn: duplicateMergeTransactionsApi,
    onSuccess: handleMutationSuccess,
    onError: (err) => {
      onError(getErrorMessage(err, "Failed to merge duplicate transactions."))
    },
  })

  const combineMutation = useMutation({
    mutationFn: combineTransactionsApi,
    onSuccess: handleMutationSuccess,
    onError: (err) => {
      onError(getErrorMessage(err, "Failed to combine transactions."))
    },
  })

  return {
    duplicateMutation,
    combineMutation,
    isPending: duplicateMutation.isPending || combineMutation.isPending,
  }
}

function dispatchMergeSubmission({
  mode,
  transactions,
  keepId,
  draft,
  timezone,
  onDuplicate,
  onCombine,
}: {
  mode: ManualMergeMode | null
  transactions: TransactionListItem[]
  keepId: string
  draft: ReturnType<typeof useTransactionDraft>["draft"]
  timezone: string | null | undefined
  onDuplicate: (payload: {
    keepTransactionId: string
    dropTransactionId: string
  }) => void
  onCombine: (payload: ReturnType<typeof buildCombinePayload>) => void
}) {
  if (mode === "duplicate") {
    onDuplicate(resolveDuplicateMergePayload(transactions, keepId))
    return
  }
  if (mode === "combine") {
    onCombine(
      buildCombinePayload(
        draft,
        transactions.map((tx) => tx.id),
        timezone
      )
    )
  }
}

function ManualMergeDialogBody({
  mode,
  keepId,
  setKeepId,
  timezone,
  formError,
  ...combineProps
}: CombineTransactionsBodyProps & {
  mode: ManualMergeMode | null
  keepId: string
  setKeepId: (id: string) => void
  timezone: string | null | undefined
  formError: string | null
}) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-5">
      {mode === "duplicate" && (
        <div className="pt-4">
          <DuplicateTransactionPicker
            transactions={combineProps.transactions}
            keepId={keepId}
            setKeepId={setKeepId}
            timezone={timezone}
          />
        </div>
      )}

      {mode === "combine" && <CombineTransactionsBody {...combineProps} />}

      {formError && (
        <Alert variant="destructive" className="mt-4">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}
    </div>
  )
}

function useManualMergeController({
  mode,
  transactions,
  timezone,
  onClose,
  onSuccess,
}: {
  mode: ManualMergeMode | null
  transactions: TransactionListItem[]
  timezone: string | null | undefined
  onClose: () => void
  onSuccess: () => void
}) {
  const [keepId, setKeepId] = useState<string>("")
  const [formError, setFormError] = useState<string | null>(null)
  const [previousSelectionKey, setPreviousSelectionKey] = useState<
    string | null
  >(null)
  const draftState = useTransactionDraft()

  const isCombine = mode === "combine"
  const combineSummary = deriveCombineSummary(isCombine, transactions)
  const selectionKey = buildSelectionKey(mode, transactions)

  if (previousSelectionKey !== selectionKey) {
    setPreviousSelectionKey(selectionKey)
    setFormError(null)
    setKeepId("")
    draftState.resetCombine(
      isCombine && selectionKey ? transactions : [],
      timezone
    )
  }

  useEffect(
    () => draftState.abortEnrichment,
    [selectionKey, draftState.abortEnrichment]
  )

  const { duplicateMutation, combineMutation, isPending } =
    useManualMergeMutations({
      onSuccess,
      onClose,
      onError: setFormError,
    })

  const handleMagicEnrich = () => {
    if (!isCombine || !combineSummary.hasSourceEmails) return
    draftState.runMagicEnrich({
      transactionIds: transactions.map((tx) => tx.id),
      timezone,
      onStart: () => setFormError(null),
      onError: (msg) => setFormError(msg),
    })
  }

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (draftState.isEnriching || isPending || draftState.draft.tagCreatePending)
      return
    setFormError(null)
    try {
      dispatchMergeSubmission({
        mode,
        transactions,
        keepId,
        draft: draftState.draft,
        timezone,
        onDuplicate: (payload) => duplicateMutation.mutate(payload),
        onCombine: (payload) => combineMutation.mutate(payload),
      })
    } catch (err) {
      setFormError(getErrorMessage(err, "Invalid input."))
    }
  }

  const canSubmit = canSubmitMerge({
    mode,
    keepId,
    transactionCount: transactions.length,
    remark: draftState.draft.remark,
    date: draftState.draft.date,
    time: draftState.draft.time,
    isPending,
    tagCreatePending: draftState.draft.tagCreatePending,
    isEnriching: draftState.isEnriching,
  })

  return {
    keepId,
    setKeepId,
    formError,
    selectionKey,
    combineSummary,
    draftState,
    isPending,
    canSubmit,
    handleMagicEnrich,
    handleSubmit,
  }
}

export function ManualMergeDialog({
  mode,
  transactions,
  accounts,
  timezone,
  onClose,
  onSuccess,
}: {
  mode: ManualMergeMode | null
  transactions: TransactionListItem[]
  accounts: AccountOption[]
  timezone: string | null | undefined
  onClose: () => void
  onSuccess: () => void
}) {
  const controller = useManualMergeController({
    mode,
    transactions,
    timezone,
    onClose,
    onSuccess,
  })
  const { title, description, submitLabel } = getMergeDialogCopy(
    mode,
    transactions.length,
    controller.isPending
  )

  return (
    <Dialog
      open={mode !== null}
      onOpenChange={(open) => {
        if (!open && !controller.isPending) onClose()
      }}
    >
      <DialogContent className="max-h-[85vh] gap-0 overflow-hidden p-0 sm:max-w-lg">
        <form
          onSubmit={controller.handleSubmit}
          className="flex max-h-[85vh] flex-col"
        >
          <DialogHeader className="border-b bg-muted/40 px-6 py-4 pr-14">
            <DialogTitle className="font-heading text-lg font-semibold tracking-tight">
              {title}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {description}
            </DialogDescription>
          </DialogHeader>

          <ManualMergeDialogBody
            mode={mode}
            transactions={transactions}
            keepId={controller.keepId}
            setKeepId={controller.setKeepId}
            timezone={timezone}
            summedAmount={controller.combineSummary.summedAmount}
            sharedCurrency={controller.combineSummary.sharedCurrency}
            hasSourceEmails={controller.combineSummary.hasSourceEmails}
            accounts={accounts}
            primaryTransaction={controller.combineSummary.primaryTransaction}
            selectionKey={controller.selectionKey}
            draft={controller.draftState.draft}
            isEnriching={controller.draftState.isEnriching}
            isPending={controller.isPending}
            editDraft={controller.draftState.edit}
            onSelectedTagIdsChange={
              controller.draftState.onSelectedTagIdsChange
            }
            onDraftTagNamesChange={controller.draftState.onDraftTagNamesChange}
            setTagCreatePending={controller.draftState.setTagCreatePending}
            onMagicEnrich={controller.handleMagicEnrich}
            formError={controller.formError}
          />

          <DialogFooter className="border-t px-6 py-3">
            <DialogClose
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={controller.isPending}
                />
              }
            >
              Cancel
            </DialogClose>
            <Button type="submit" size="sm" disabled={!controller.canSubmit}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
