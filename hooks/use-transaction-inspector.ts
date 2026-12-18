"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import {
  useEffect,
  useImperativeHandle,
  useState,
  type Ref,
  type SubmitEvent,
} from "react"

import { useNumberFormat } from "@/hooks/use-number-format"
import { useTransactionDraft } from "@/hooks/use-transaction-draft"
import type { useTransactionReview } from "@/hooks/use-transaction-review"
import { patchTagsQueryCache } from "@/lib/api/tags"
import { transactionInspectorQuery } from "@/lib/api/transaction-inspector"
import {
  deleteTransactionApi,
  invalidateTransactionRelatedQueries,
  markTransactionsReviewedApi,
  saveTransfersApi,
  splitTransactionSourceApi,
  updateTransactionApi,
} from "@/lib/api/transactions"
import { invalidateTriageRelatedQueries } from "@/lib/api/triage"
import type {
  AccountOption,
  TransactionInspectorView,
  TransactionListItem,
} from "@/lib/api/types.generated"
import { getErrorMessage } from "@/lib/errors"
import type { NumberFormatConfig } from "@/lib/number-format"
import {
  buildInspectorPatch,
  createInspectorDraft,
  getInspectorBaselineKey,
  normalizeAccountId,
  shouldSyncInspectorDraft,
  UNASSIGNED_ACCOUNT,
} from "@/lib/transaction-draft"

export type Review = ReturnType<typeof useTransactionReview>
export type NavigationGuard = { hasDraft: boolean; busy: boolean }

function resolveAmountCurrency({
  tx,
  isIncome,
  receivingCurrency,
  convertToLocalCurrency,
  localCurrency,
}: {
  tx: TransactionListItem
  isIncome: boolean
  receivingCurrency: string
  convertToLocalCurrency: boolean
  localCurrency: string
}): string {
  if (isIncome) return receivingCurrency
  if (tx.isForeignCurrency && !convertToLocalCurrency) return tx.currency
  return localCurrency
}

function useInspectorMutations({
  detail,
  timezone,
  numberFormat,
  resetInspector,
  onTransactionMutated,
  review,
  setFormError,
  setStatusMessage,
}: {
  detail: TransactionInspectorView
  timezone: string | null | undefined
  numberFormat: NumberFormatConfig
  resetInspector: (
    tx: TransactionListItem,
    timezone: string | null | undefined,
    numberFormat: NumberFormatConfig
  ) => void
  onTransactionMutated?: () => void
  review: Review
  setFormError: (err: string | null) => void
  setStatusMessage: (msg: string | null) => void
}) {
  const queryClient = useQueryClient()
  const tx = detail.transaction

  const handleMutationError = (fallback: string) => (err: unknown) => {
    setFormError(getErrorMessage(err, fallback))
  }

  const invalidateAll = () => {
    invalidateTransactionRelatedQueries(queryClient)
    onTransactionMutated?.()
  }

  function patchInspector(
    update: (transaction: TransactionListItem) => TransactionListItem
  ) {
    queryClient.setQueryData(
      transactionInspectorQuery(tx.id).queryKey,
      (previous) =>
        previous
          ? { ...previous, transaction: update(previous.transaction) }
          : previous
    )
  }

  const updateMutation = useMutation({
    mutationFn: updateTransactionApi,
    onSuccess: (updatedTx) => {
      resetInspector(updatedTx, timezone, numberFormat)
      patchInspector(() => updatedTx)
      patchTagsQueryCache(
        queryClient,
        updatedTx.tags ?? [],
        updatedTx.updated_at_utc
      )
      setFormError(null)
      setStatusMessage("Transaction updated.")
      invalidateAll()
    },
    onError: handleMutationError("Failed to update transaction."),
  })

  const deleteMutation = useMutation({
    mutationFn: deleteTransactionApi,
    onSuccess: () => {
      invalidateAll()
      review.close()
    },
    onError: handleMutationError("Failed to delete transaction."),
  })

  const dispositionMutation = useMutation({
    mutationFn: () =>
      saveTransfersApi([
        {
          action: "non_transaction",
          expected_transaction_id: tx.id,
          email_ids: detail.sources.map((source) => source.email_id),
        },
      ]),
    onSuccess: () => {
      invalidateTriageRelatedQueries(queryClient)
      onTransactionMutated?.()
      review.close()
    },
    onError: handleMutationError("Failed to mark as non-transaction."),
  })

  const splitMutation = useMutation({
    mutationFn: splitTransactionSourceApi,
    onSuccess: () => {
      setFormError(null)
      setStatusMessage("Email split into its own transaction.")
      invalidateAll()
    },
    onError: handleMutationError("Failed to split email source."),
  })

  const markReviewedMutation = useMutation({
    mutationFn: async () => {
      const { updatedCount } = await markTransactionsReviewedApi([tx.id])
      if (!updatedCount)
        throw new Error("This transaction could not be marked reviewed.")
    },
    onSuccess: () => {
      patchInspector((transaction) => ({ ...transaction, reviewed: 1 }))
      setFormError(null)
      setStatusMessage("Marked as reviewed.")
      invalidateAll()
    },
    onError: handleMutationError("Failed to mark transaction reviewed."),
  })

  return {
    updateMutation,
    deleteMutation,
    dispositionMutation,
    splitMutation,
    markReviewedMutation,
  }
}

export function useTransactionInspector({
  detail,
  accounts,
  localCurrency,
  timezone,
  onTransactionMutated,
  review,
  navigationGuard,
  transferEditorOpen,
}: {
  detail: TransactionInspectorView
  accounts: AccountOption[]
  localCurrency: string
  timezone: string | null | undefined
  onTransactionMutated?: () => void
  review: Review
  navigationGuard: Ref<NavigationGuard>
  transferEditorOpen: boolean
}) {
  const tx = detail.transaction
  const isTransfer = tx.kind === "transfer"
  const isIncome = tx.kind === "income"
  const numberFormat = useNumberFormat()

  const {
    draft,
    hasDraft,
    isEnriching,
    edit: editDraft,
    onSelectedTagIdsChange,
    onDraftTagNamesChange,
    resetInspector,
    setTagCreatePending,
    runMagicEnrich,
  } = useTransactionDraft(() =>
    createInspectorDraft(tx, timezone, numberFormat)
  )

  const accountId = draft.accountId ?? UNASSIGNED_ACCOUNT
  const receivingCurrency =
    accounts.find((account) => account.id === accountId)?.currency ??
    tx.currency
  const amountCurrency = resolveAmountCurrency({
    tx,
    isIncome,
    receivingCurrency,
    convertToLocalCurrency: draft.convertToLocalCurrency,
    localCurrency,
  })

  const [formError, setFormError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const sourceKey = getInspectorBaselineKey(
    tx.updated_at_utc,
    timezone,
    numberFormat
  )
  const shouldSyncDraft = shouldSyncInspectorDraft(draft, sourceKey, {
    isEnriching,
  })
  useEffect(() => {
    if (shouldSyncDraft) resetInspector(tx, timezone, numberFormat)
  }, [shouldSyncDraft, resetInspector, tx, timezone, numberFormat])

  const {
    updateMutation,
    deleteMutation,
    dispositionMutation,
    splitMutation,
    markReviewedMutation,
  } = useInspectorMutations({
    detail,
    timezone,
    numberFormat,
    resetInspector,
    onTransactionMutated,
    review,
    setFormError,
    setStatusMessage,
  })

  const saveDisabled = [
    review.pending,
    isEnriching,
    draft.tagCreatePending,
    deleteMutation.isPending,
    splitMutation.isPending,
    dispositionMutation.isPending,
    transferEditorOpen,
  ].some(Boolean)

  useImperativeHandle(
    navigationGuard,
    () => ({ hasDraft, busy: saveDisabled }),
    [hasDraft, saveDisabled]
  )

  function changeRemark(value: string) {
    editDraft("remark", {
      remark: value,
      remarkUserEdited:
        tx.remark_user_edited || value.trim() !== tx.remark.trim(),
    })
  }

  function changeAccount(value: string) {
    if (isIncome) {
      const next = accounts.find((account) => account.id === value)
      if (!next) return
      if (next.currency !== receivingCurrency)
        editDraft("amount", { amount: "" })
    }
    editDraft("account", { accountId: normalizeAccountId(value) })
  }

  function handleSave(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saveDisabled) return
    const advance =
      event.nativeEvent.submitter?.getAttribute("value") === "save-and-next"
    setFormError(null)
    setStatusMessage(null)
    try {
      const patch = buildInspectorPatch(
        draft,
        {
          id: tx.id,
          currency: tx.currency,
          isIncome,
          receivingCurrency,
          localCurrency,
        },
        numberFormat
      )
      void review.write(() => updateMutation.mutateAsync(patch), advance)
    } catch (err) {
      setFormError(getErrorMessage(err, "Invalid input."))
    }
  }

  function handleMagicEnrich() {
    runMagicEnrich({
      transactionIds: [tx.id],
      timezone: draft.baseline?.timezone,
      extraDisabled: saveDisabled,
      onStart: () => {
        setFormError(null)
        setStatusMessage(null)
      },
      onError: setFormError,
    })
  }

  function handleMarkReviewed() {
    setFormError(null)
    setStatusMessage(null)
    void review.write(() => markReviewedMutation.mutateAsync(), false)
  }

  return {
    tx,
    isTransfer,
    isIncome,
    reviewed: tx.reviewed === 1,
    draft,
    accountId,
    hasDraft,
    isEnriching,
    amountCurrency,
    formError,
    statusMessage,
    saveDisabled,
    editDraft,
    changeRemark,
    changeAccount,
    onSelectedTagIdsChange,
    onDraftTagNamesChange,
    setTagCreatePending,
    handleSave,
    handleMagicEnrich,
    handleMarkReviewed,
    deleteTransaction: () => deleteMutation.mutate(tx.id),
    isDeleting: deleteMutation.isPending,
    markNonTransaction: () => dispositionMutation.mutate(),
    isMarkingNonTransaction: dispositionMutation.isPending,
    splitSource: (emailId: string) =>
      splitMutation.mutate({ transactionId: tx.id, emailId }),
    isUpdating: updateMutation.isPending,
  }
}
