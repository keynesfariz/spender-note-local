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
      onError(
        err instanceof Error
          ? err.message
          : "Failed to merge duplicate transactions."
      )
    },
  })

  const combineMutation = useMutation({
    mutationFn: combineTransactionsApi,
    onSuccess: handleMutationSuccess,
    onError: (err) => {
      onError(
        err instanceof Error ? err.message : "Failed to combine transactions."
      )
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
  const [keepId, setKeepId] = useState<string>("")
  const [formError, setFormError] = useState<string | null>(null)
  const [previousSelectionKey, setPreviousSelectionKey] = useState<
    string | null
  >(null)
  const {
    draft,
    isEnriching,
    abortEnrichment,
    edit: editDraft,
    onSelectedTagIdsChange,
    onDraftTagNamesChange,
    resetCombine,
    setTagCreatePending,
    runMagicEnrich,
  } = useTransactionDraft()

  const isCombine = mode === "combine"
  const { primaryTransaction, hasSourceEmails, summedAmount, sharedCurrency } =
    deriveCombineSummary(isCombine, transactions)
  const selectionKey = buildSelectionKey(mode, transactions)

  if (previousSelectionKey !== selectionKey) {
    setPreviousSelectionKey(selectionKey)
    setFormError(null)
    setKeepId("")
    resetCombine(isCombine && selectionKey ? transactions : [], timezone)
  }

  useEffect(() => abortEnrichment, [selectionKey, abortEnrichment])

  const { duplicateMutation, combineMutation, isPending } =
    useManualMergeMutations({
      onSuccess,
      onClose,
      onError: setFormError,
    })

  const handleMagicEnrich = () => {
    if (!isCombine || !hasSourceEmails) return
    runMagicEnrich({
      transactionIds: transactions.map((tx) => tx.id),
      timezone,
      onStart: () => setFormError(null),
      onError: (msg) => setFormError(msg),
    })
  }

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (isEnriching || isPending || draft.tagCreatePending) return
    setFormError(null)
    try {
      dispatchMergeSubmission({
        mode,
        transactions,
        keepId,
        draft,
        timezone,
        onDuplicate: (payload) => duplicateMutation.mutate(payload),
        onCombine: (payload) => combineMutation.mutate(payload),
      })
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Invalid input.")
    }
  }

  const canSubmit = canSubmitMerge({
    mode,
    keepId,
    transactionCount: transactions.length,
    remark: draft.remark,
    date: draft.date,
    time: draft.time,
    isPending,
    tagCreatePending: draft.tagCreatePending,
    isEnriching,
  })
  const { title, description, submitLabel } = getMergeDialogCopy(
    mode,
    transactions.length,
    isPending
  )

  return (
    <Dialog
      open={mode !== null}
      onOpenChange={(open) => {
        if (!open && !isPending) onClose()
      }}
    >
      <DialogContent className="max-h-[85vh] gap-0 overflow-hidden p-0 sm:max-w-lg">
        <form onSubmit={handleSubmit} className="flex max-h-[85vh] flex-col">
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
            keepId={keepId}
            setKeepId={setKeepId}
            timezone={timezone}
            summedAmount={summedAmount}
            sharedCurrency={sharedCurrency}
            hasSourceEmails={hasSourceEmails}
            accounts={accounts}
            primaryTransaction={primaryTransaction}
            selectionKey={selectionKey}
            draft={draft}
            isEnriching={isEnriching}
            isPending={isPending}
            editDraft={editDraft}
            onSelectedTagIdsChange={onSelectedTagIdsChange}
            onDraftTagNamesChange={onDraftTagNamesChange}
            setTagCreatePending={setTagCreatePending}
            onMagicEnrich={handleMagicEnrich}
            formError={formError}
          />

          <DialogFooter className="border-t px-6 py-3">
            <DialogClose
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isPending}
                />
              }
            >
              Cancel
            </DialogClose>
            <Button type="submit" size="sm" disabled={!canSubmit}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
