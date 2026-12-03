"use client"

import { DuplicateTransactionPicker } from "./duplicate-transaction-picker"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState, type SubmitEvent } from "react"

import { MagicEnrichControl } from "@/components/transactions/magic-enrich"
import {
  TransactionForm,
  TransactionFormFields,
  UNASSIGNED_ACCOUNT,
} from "@/components/transactions/transaction-form"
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
import { categoriesQuery } from "@/lib/api/categories"
import { tagsQuery } from "@/lib/api/tags"
import {
  combineTransactionsApi,
  duplicateMergeTransactionsApi,
  invalidateTransactionRelatedQueries,
} from "@/lib/api/transactions"
import {
  type AccountOption,
  type TransactionListItem,
} from "@/lib/api/types.generated"
import { formatMinorCurrency } from "@/lib/format"
import {
  buildCombinePayload,
  getPrimaryCombineTransaction,
  normalizeAccountId,
} from "@/lib/transaction-draft"

export type ManualMergeMode = "duplicate" | "combine"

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
  const queryClient = useQueryClient()
  const catListQuery = useQuery({
    ...categoriesQuery(),
    enabled: mode === "combine",
  })
  const tagListQuery = useQuery({
    ...tagsQuery(),
    enabled: mode === "combine",
  })

  const [keepId, setKeepId] = useState<string>("")
  const [formError, setFormError] = useState<string | null>(null)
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
  const {
    remark,
    category,
    selectedTagIds,
    draftTagNames,
    tagCreatePending,
    date,
    time,
    note,
    magicStatus,
    magicChangedFields,
  } = draft
  const accountId = draft.accountId ?? UNASSIGNED_ACCOUNT

  const primaryTransaction = useMemo(
    () =>
      mode === "combine"
        ? getPrimaryCombineTransaction(transactions)
        : undefined,
    [mode, transactions]
  )

  const hasSourceEmails = useMemo(
    () => mode === "combine" && transactions.some((tx) => tx.sourceCount > 0),
    [mode, transactions]
  )

  const summedAmount = useMemo(
    () => transactions.reduce((sum, tx) => sum + tx.amount_minor, 0),
    [transactions]
  )
  const sharedCurrency = transactions[0]?.currency ?? "USD"

  const [previousSelectionKey, setPreviousSelectionKey] = useState<
    string | null
  >(null)
  const selectionKey = useMemo(
    () =>
      mode && transactions.length >= 2
        ? `${mode}:${transactions
            .map((tx) => tx.id)
            .sort()
            .join(",")}`
        : null,
    [mode, transactions]
  )

  if (previousSelectionKey !== selectionKey) {
    setPreviousSelectionKey(selectionKey)
    setFormError(null)
    setKeepId("")
    resetCombine(
      mode === "combine" && selectionKey ? transactions : [],
      timezone
    )
  }

  useEffect(() => abortEnrichment, [selectionKey, abortEnrichment])

  const invalidateAll = () => {
    invalidateTransactionRelatedQueries(queryClient)
  }

  const duplicateMutation = useMutation({
    mutationFn: duplicateMergeTransactionsApi,
    onSuccess: () => {
      invalidateAll()
      onSuccess()
      onClose()
    },
    onError: (err) => {
      setFormError(
        err instanceof Error
          ? err.message
          : "Failed to merge duplicate transactions."
      )
    },
  })

  const combineMutation = useMutation({
    mutationFn: combineTransactionsApi,
    onSuccess: () => {
      invalidateAll()
      onSuccess()
      onClose()
    },
    onError: (err) => {
      setFormError(
        err instanceof Error ? err.message : "Failed to combine transactions."
      )
    },
  })

  const isPending = duplicateMutation.isPending || combineMutation.isPending

  const handleMagicEnrich = () => {
    if (mode !== "combine" || !hasSourceEmails) return
    runMagicEnrich({
      transactionIds: transactions.map((tx) => tx.id),
      timezone,
      onStart: () => {
        setFormError(null)
      },
      onError: (msg) => {
        setFormError(msg)
      },
    })
  }

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (isEnriching || isPending || tagCreatePending) return
    setFormError(null)

    if (mode === "duplicate") {
      if (transactions.length !== 2 || !keepId) {
        setFormError("Choose which transaction to keep.")
        return
      }
      const dropTx = transactions.find((tx) => tx.id !== keepId)
      if (!dropTx) {
        setFormError("Could not determine the duplicate transaction to remove.")
        return
      }
      duplicateMutation.mutate({
        keepTransactionId: keepId,
        dropTransactionId: dropTx.id,
      })
      return
    }

    if (mode === "combine") {
      try {
        const payload = buildCombinePayload(
          draft,
          transactions.map((tx) => tx.id),
          timezone
        )
        combineMutation.mutate(payload)
      } catch (err) {
        setFormError(err instanceof Error ? err.message : "Invalid input.")
      }
    }
  }

  const canSubmit =
    mode === "duplicate"
      ? Boolean(keepId) && transactions.length === 2 && !isPending
      : Boolean(remark.trim()) &&
        Boolean(date.trim()) &&
        Boolean(time.trim()) &&
        transactions.length >= 2 &&
        !isPending &&
        !tagCreatePending &&
        !isEnriching

  const dialogTitle =
    mode === "duplicate" ? "Duplicate merge" : "Combine transactions"
  const dialogDescription =
    mode === "duplicate"
      ? "Choose which transaction to keep. The other transaction will be deleted, and all linked emails from both will stay attached."
      : `Combining ${transactions.length} transactions into one entry with their summed amount and all linked emails preserved.`

  const combineFormFields = (
    <TransactionForm
      note={{
        disabled: isEnriching || isPending,
        value: note,
        onChange: (value) => editDraft("note", { note: value }),
        valid: magicChangedFields.has("Note"),
      }}
      details={
        <TransactionFormFields
          values={{
            remark,
            category,
            accountId,
            date,
            time,
          }}
          options={{
            categories: catListQuery.data,
            accounts,
            tagPicker: {
              tags: tagListQuery.data ?? [],
              selectedTagIds,
              onChange: onSelectedTagIdsChange,
              draftTagNames,
              onDraftTagNamesChange,
              onCreatePendingChange: setTagCreatePending,
              disabled: isEnriching || isPending,
            },
            tagPickerKey: selectionKey ?? undefined,
          }}
          handlers={{
            onRemarkChange: (value) =>
              editDraft("remark", {
                remark: value,
                remarkUserEdited:
                  Boolean(primaryTransaction?.remark_user_edited) ||
                  value.trim() !== (primaryTransaction?.remark ?? "").trim(),
              }),
            onCategoryChange: (value) =>
              editDraft("category", { category: value }),
            onAccountChange: (value) =>
              editDraft("account", {
                accountId: normalizeAccountId(value),
              }),
            onDateChange: (value) => editDraft("date", { date: value }),
            onTimeChange: (value) => editDraft("date", { time: value }),
          }}
          meta={{
            remarkRequired: true,
            remarkError: !remark.trim() ? "Remark is required." : null,
            missingAccountLabel:
              primaryTransaction?.account_id === accountId
                ? primaryTransaction.account_name
                : null,
            dateLabel: "Occurred date and time",
            dateAriaLabel: "Combined transaction date and time",
            inert: isEnriching,
            validFields: magicChangedFields,
          }}
        />
      }
    />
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
              {dialogTitle}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {dialogDescription}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-5">
            {mode === "duplicate" && (
              <div className="pt-4">
                <DuplicateTransactionPicker
                  transactions={transactions}
                  keepId={keepId}
                  setKeepId={setKeepId}
                  timezone={timezone}
                />
              </div>
            )}

            {mode === "combine" && (
              <div className="space-y-5">
                <div className="-mx-6 flex flex-wrap items-center justify-between gap-3 border-b bg-summary px-6 py-3.5">
                  <div>
                    <p className="text-xs text-muted-foreground">
                      Combined total ({transactions.length} transactions)
                    </p>
                    <p className="font-heading text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                      {formatMinorCurrency(summedAmount, sharedCurrency)}
                    </p>
                  </div>
                  {hasSourceEmails && (
                    <MagicEnrichControl
                      isEnriching={isEnriching}
                      disabled={isPending || tagCreatePending}
                      onClick={handleMagicEnrich}
                      description="Fill remark, category, tags, date, time, and note from attached emails."
                      statusMessage={magicStatus}
                    />
                  )}
                </div>

                {combineFormFields}
              </div>
            )}

            {formError && (
              <Alert variant="destructive" className="mt-4">
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}
          </div>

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
              {isPending
                ? mode === "duplicate"
                  ? "Merging..."
                  : "Combining..."
                : mode === "duplicate"
                  ? "Merge duplicate"
                  : "Combine transactions"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
