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

function getMergeDialogCopy(
  mode: ManualMergeMode | null,
  count: number,
  isPending: boolean
) {
  if (mode === "duplicate") {
    return {
      title: "Duplicate merge",
      description:
        "Choose which transaction to keep. The other transaction will be deleted, and all linked emails from both will stay attached.",
      submitLabel: isPending ? "Merging..." : "Merge duplicate",
    }
  }
  return {
    title: "Combine transactions",
    description: `Combining ${count} transactions into one entry with their summed amount and all linked emails preserved.`,
    submitLabel: isPending ? "Combining..." : "Combine transactions",
  }
}

function resolveDuplicateMergePayload(
  transactions: TransactionListItem[],
  keepId: string
): { keepTransactionId: string; dropTransactionId: string } {
  if (transactions.length !== 2 || !keepId) {
    throw new Error("Choose which transaction to keep.")
  }
  const dropTx = transactions.find((tx) => tx.id !== keepId)
  if (!dropTx) {
    throw new Error("Could not determine the duplicate transaction to remove.")
  }
  return { keepTransactionId: keepId, dropTransactionId: dropTx.id }
}

function canSubmitMerge({
  mode,
  keepId,
  transactionCount,
  remark,
  date,
  time,
  isPending,
  tagCreatePending,
  isEnriching,
}: {
  mode: ManualMergeMode | null
  keepId: string
  transactionCount: number
  remark: string
  date: string
  time: string
  isPending: boolean
  tagCreatePending: boolean
  isEnriching: boolean
}): boolean {
  if (isPending) return false
  if (mode === "duplicate") {
    return Boolean(keepId) && transactionCount === 2
  }
  return (
    Boolean(remark.trim()) &&
    Boolean(date.trim()) &&
    Boolean(time.trim()) &&
    transactionCount >= 2 &&
    !tagCreatePending &&
    !isEnriching
  )
}

function CombineTotalBanner({
  transactionCount,
  summedAmount,
  sharedCurrency,
  hasSourceEmails,
  isEnriching,
  disabled,
  magicStatus,
  onMagicEnrich,
}: {
  transactionCount: number
  summedAmount: number
  sharedCurrency: string
  hasSourceEmails: boolean
  isEnriching: boolean
  disabled: boolean
  magicStatus: string | null
  onMagicEnrich: () => void
}) {
  return (
    <div className="-mx-6 flex flex-wrap items-center justify-between gap-3 border-b bg-summary px-6 py-3.5">
      <div>
        <p className="text-xs text-muted-foreground">
          Combined total ({transactionCount} transactions)
        </p>
        <p className="font-heading text-2xl font-semibold tracking-tight text-foreground tabular-nums">
          {formatMinorCurrency(summedAmount, sharedCurrency)}
        </p>
      </div>
      {hasSourceEmails && (
        <MagicEnrichControl
          isEnriching={isEnriching}
          disabled={disabled}
          onClick={onMagicEnrich}
          description="Fill remark, category, tags, date, time, and note from attached emails."
          statusMessage={magicStatus}
        />
      )}
    </div>
  )
}

function isRemarkUserEdited(
  primaryTransaction: TransactionListItem | undefined,
  value: string
): boolean {
  return (
    Boolean(primaryTransaction?.remark_user_edited) ||
    value.trim() !== (primaryTransaction?.remark ?? "").trim()
  )
}

function CombineTransactionsBody({
  transactions,
  summedAmount,
  sharedCurrency,
  hasSourceEmails,
  accounts,
  primaryTransaction,
  selectionKey,
  draft,
  isEnriching,
  isPending,
  editDraft,
  onSelectedTagIdsChange,
  onDraftTagNamesChange,
  setTagCreatePending,
  onMagicEnrich,
}: {
  transactions: TransactionListItem[]
  summedAmount: number
  sharedCurrency: string
  hasSourceEmails: boolean
  accounts: AccountOption[]
  primaryTransaction: TransactionListItem | undefined
  selectionKey: string | null
  draft: ReturnType<typeof useTransactionDraft>["draft"]
  isEnriching: boolean
  isPending: boolean
  editDraft: ReturnType<typeof useTransactionDraft>["edit"]
  onSelectedTagIdsChange: ReturnType<
    typeof useTransactionDraft
  >["onSelectedTagIdsChange"]
  onDraftTagNamesChange: ReturnType<
    typeof useTransactionDraft
  >["onDraftTagNamesChange"]
  setTagCreatePending: ReturnType<
    typeof useTransactionDraft
  >["setTagCreatePending"]
  onMagicEnrich: () => void
}) {
  const catListQuery = useQuery(categoriesQuery())
  const tagListQuery = useQuery(tagsQuery())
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
  const isBusy = isEnriching || isPending
  const missingAccountLabel =
    primaryTransaction?.account_id === accountId
      ? primaryTransaction.account_name
      : null

  return (
    <div className="space-y-5">
      <CombineTotalBanner
        transactionCount={transactions.length}
        summedAmount={summedAmount}
        sharedCurrency={sharedCurrency}
        hasSourceEmails={hasSourceEmails}
        isEnriching={isEnriching}
        disabled={isPending || tagCreatePending}
        magicStatus={magicStatus}
        onMagicEnrich={onMagicEnrich}
      />

      <TransactionForm
        note={{
          disabled: isBusy,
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
                disabled: isBusy,
              },
              tagPickerKey: selectionKey ?? undefined,
            }}
            handlers={{
              onRemarkChange: (value) =>
                editDraft("remark", {
                  remark: value,
                  remarkUserEdited: isRemarkUserEdited(
                    primaryTransaction,
                    value
                  ),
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
              missingAccountLabel,
              dateLabel: "Occurred date and time",
              dateAriaLabel: "Combined transaction date and time",
              inert: isEnriching,
              validFields: magicChangedFields,
            }}
          />
        }
      />
    </div>
  )
}

function buildSelectionKey(
  mode: ManualMergeMode | null,
  transactions: TransactionListItem[]
): string | null {
  if (!mode || transactions.length < 2) return null
  const ids = transactions
    .map((tx) => tx.id)
    .sort()
    .join(",")
  return `${mode}:${ids}`
}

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
  const primaryTransaction = useMemo(
    () => (isCombine ? getPrimaryCombineTransaction(transactions) : undefined),
    [isCombine, transactions]
  )
  const hasSourceEmails = useMemo(
    () => isCombine && transactions.some((tx) => tx.sourceCount > 0),
    [isCombine, transactions]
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
    () => buildSelectionKey(mode, transactions),
    [mode, transactions]
  )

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
      if (mode === "duplicate") {
        duplicateMutation.mutate(
          resolveDuplicateMergePayload(transactions, keepId)
        )
        return
      }
      if (isCombine) {
        const payload = buildCombinePayload(
          draft,
          transactions.map((tx) => tx.id),
          timezone
        )
        combineMutation.mutate(payload)
      }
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

            {isCombine && (
              <CombineTransactionsBody
                transactions={transactions}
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
              />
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
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
