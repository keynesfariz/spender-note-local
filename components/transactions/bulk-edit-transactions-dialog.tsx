"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
  type SubmitEvent,
} from "react"

import { TagMultiSelect } from "@/components/tags/tag-multi-select"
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
import { Field, FieldLabel } from "@/components/ui/field"
import { useToastManager } from "@/components/ui/toast"
import { categoriesQuery } from "@/lib/api/categories"
import { tagsQuery } from "@/lib/api/tags"
import {
  bulkUpdateTransactionsApi,
  invalidateTransactionRelatedQueries,
} from "@/lib/api/transactions"
import type {
  AccountOption,
  BulkUpdateTransactionsResult,
  CategorySummary,
  TagSummary,
  TransactionListItem,
} from "@/lib/api/types.generated"
import { getErrorMessage } from "@/lib/errors"
import { formatTxCount } from "@/lib/format"
import {
  buildBulkEditPayload,
  createBulkEditDraftState,
  deriveBulkEditInitialState,
  getBulkEditEligibility,
  resetBulkEditTags,
  setBulkEditAccount,
  setBulkEditCategory,
  setBulkEditMarkReviewed,
  setBulkEditTags,
  toggleBulkEditSyncTags,
  type BulkEditDraftState,
  type BulkEditEligibility,
  type BulkEditInitialState,
} from "@/lib/transaction-bulk-edit"

import {
  canApplyBulkEdit,
  mergeTagOptions,
  resolveNextTagIds,
} from "./bulk-edit-dialog-helpers"
import {
  BulkEditAccountField,
  BulkEditCategoryField,
  BulkEditMarkReviewedToggle,
  BulkEditResetTagsButton,
  BulkEditSummaryBanner,
  BulkEditSyncTagsToggle,
} from "./bulk-edit-transactions-dialog-fields"
import { notifyEmptiedProvisionalAccounts } from "./provisional-account-toast"

type BulkEditTransactionsDialogProps = {
  open: boolean
  sessionKey: number
  transactions: TransactionListItem[]
  accounts: AccountOption[]
  onClose: () => void
  onSuccess: () => void
}

type BulkEditBodyProps = {
  state: BulkEditDraftState
  initial: BulkEditInitialState
  eligibility: BulkEditEligibility
  accounts: AccountOption[]
  categories: CategorySummary[] | undefined
  tagOptions: TagSummary[]
  sessionKey: number
  selectedCount: number
  formError: string | null
  onAccountChange: (value: string) => void
  onCategoryChange: (value: string) => void
  onTagsChange: Dispatch<SetStateAction<string[]>>
  onToggleSyncTags: () => void
  onResetTags: () => void
  onMarkReviewedChange: (checked: boolean) => void
  onTagCreatePendingChange: (pending: boolean) => void
}

function BulkEditDialogBody(props: BulkEditBodyProps) {
  const { state, initial } = props
  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-6 py-4">
      <BulkEditAccountField
        state={state}
        initial={initial}
        eligibility={props.eligibility}
        accounts={props.accounts}
        onAccountChange={props.onAccountChange}
      />
      <BulkEditCategoryField
        state={state}
        initial={initial}
        categories={props.categories}
        onCategoryChange={props.onCategoryChange}
      />
      <Field>
        <FieldLabel>Tags</FieldLabel>
        <TagMultiSelect
          key={props.sessionKey}
          tags={props.tagOptions}
          selectedTagIds={state.selectedTagIds}
          onChange={props.onTagsChange}
          onCreatePendingChange={props.onTagCreatePendingChange}
        />
      </Field>
      <BulkEditSyncTagsToggle
        state={state}
        initial={initial}
        selectedCount={props.selectedCount}
        onToggle={props.onToggleSyncTags}
      />
      <BulkEditResetTagsButton state={state} onReset={props.onResetTags} />
      {initial.hasUnreviewed ? (
        <BulkEditMarkReviewedToggle
          state={state}
          selectedCount={props.selectedCount}
          onChange={props.onMarkReviewedChange}
        />
      ) : null}
      <BulkEditSummaryBanner
        state={state}
        accounts={props.accounts}
        selectedCount={props.selectedCount}
      />
      {props.formError ? (
        <Alert variant="destructive">
          <AlertDescription>{props.formError}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  )
}

function useBulkEditController({
  sessionKey,
  transactions,
  accounts,
  onClose,
  onSuccess,
}: Omit<BulkEditTransactionsDialogProps, "open">) {
  const queryClient = useQueryClient()
  const toastManager = useToastManager()
  const [state, setState] = useState<BulkEditDraftState>(() =>
    createBulkEditDraftState(transactions)
  )
  const [previousSessionKey, setPreviousSessionKey] = useState(sessionKey)
  const [tagCreatePending, setTagCreatePending] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  if (previousSessionKey !== sessionKey) {
    setPreviousSessionKey(sessionKey)
    setState(createBulkEditDraftState(transactions))
    setFormError(null)
    setTagCreatePending(false)
  }

  const initial = useMemo(
    () => deriveBulkEditInitialState(transactions),
    [transactions]
  )
  const eligibility = useMemo(
    () => getBulkEditEligibility(transactions, accounts),
    [transactions, accounts]
  )
  const categoriesQueryResult = useQuery(categoriesQuery())
  const tagsQueryResult = useQuery(tagsQuery())
  const tagOptions = useMemo(
    () => mergeTagOptions(tagsQueryResult.data, initial.fallbackTagOptions),
    [tagsQueryResult.data, initial.fallbackTagOptions]
  )
  const selectedIds = useMemo(
    () => transactions.map((tx) => tx.id),
    [transactions]
  )

  const mutation = useMutation({
    mutationFn: bulkUpdateTransactionsApi,
    onSuccess: (result: BulkUpdateTransactionsResult) => {
      notifyEmptiedProvisionalAccounts(
        toastManager,
        result.emptiedProvisionalAccounts
      )
      toastManager.add({
        title: `Updated ${formatTxCount(selectedIds.length)}`,
        type: "success",
      })
      invalidateTransactionRelatedQueries(queryClient)
      onSuccess()
      onClose()
    },
    onError: (error) => {
      setFormError(getErrorMessage(error, "Failed to update transactions."))
    },
  })

  const onAccountChange = (value: string) =>
    setState((prev) => setBulkEditAccount(prev, value))
  const onCategoryChange = (value: string) =>
    setState((prev) => setBulkEditCategory(prev, value))
  const onTagsChange: Dispatch<SetStateAction<string[]>> = (action) =>
    setState((prev) =>
      setBulkEditTags(prev, resolveNextTagIds(prev.selectedTagIds, action))
    )
  const onToggleSyncTags = () =>
    setState((prev) => toggleBulkEditSyncTags(prev))
  const onResetTags = () =>
    setState((prev) => resetBulkEditTags(prev, initial.initialTagIds))
  const onMarkReviewedChange = (checked: boolean) =>
    setState((prev) => setBulkEditMarkReviewed(prev, checked))
  const onTagCreatePendingChange = (pending: boolean) =>
    setTagCreatePending(pending)

  const canApply = canApplyBulkEdit(state, tagCreatePending, mutation.isPending)

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canApply) return
    const payload = buildBulkEditPayload(state, transactions)
    if (!payload) return
    setFormError(null)
    mutation.mutate(payload)
  }

  return {
    state,
    initial,
    eligibility,
    categories: categoriesQueryResult.data,
    tagOptions,
    formError,
    canApply,
    tagCreatePending,
    isPending: mutation.isPending,
    handleSubmit,
    onAccountChange,
    onCategoryChange,
    onTagsChange,
    onToggleSyncTags,
    onResetTags,
    onMarkReviewedChange,
    onTagCreatePendingChange,
  }
}

export function BulkEditTransactionsDialog({
  open,
  sessionKey,
  transactions,
  accounts,
  onClose,
  onSuccess,
}: BulkEditTransactionsDialogProps) {
  const controller = useBulkEditController({
    sessionKey,
    transactions,
    accounts,
    onClose,
    onSuccess,
  })
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !controller.isPending && !controller.tagCreatePending)
          onClose()
      }}
    >
      <DialogContent className="max-h-[85vh] gap-0 overflow-hidden p-0 sm:max-w-lg">
        <form
          onSubmit={controller.handleSubmit}
          className="flex max-h-[85vh] flex-col"
        >
          <DialogHeader className="border-b bg-muted/40 px-6 py-4 pr-14">
            <DialogTitle className="font-heading text-lg font-semibold tracking-tight">
              Bulk edit
            </DialogTitle>
            <DialogDescription className="text-xs">
              Update {formatTxCount(transactions.length)} in one action.
              Only fields you change will be applied.
            </DialogDescription>
          </DialogHeader>

          <BulkEditDialogBody
            state={controller.state}
            initial={controller.initial}
            eligibility={controller.eligibility}
            accounts={accounts}
            categories={controller.categories}
            tagOptions={controller.tagOptions}
            sessionKey={sessionKey}
            selectedCount={transactions.length}
            formError={controller.formError}
            onAccountChange={controller.onAccountChange}
            onCategoryChange={controller.onCategoryChange}
            onTagsChange={controller.onTagsChange}
            onToggleSyncTags={controller.onToggleSyncTags}
            onResetTags={controller.onResetTags}
            onMarkReviewedChange={controller.onMarkReviewedChange}
            onTagCreatePendingChange={controller.onTagCreatePendingChange}
          />

          <DialogFooter className="border-t px-6 py-3">
            <DialogClose
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={
                    controller.isPending || controller.tagCreatePending
                  }
                />
              }
            >
              Cancel
            </DialogClose>
            <Button type="submit" size="sm" disabled={!controller.canApply}>
              {controller.isPending ? "Applying..." : "Apply"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
