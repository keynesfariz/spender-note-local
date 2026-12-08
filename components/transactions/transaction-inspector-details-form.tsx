import { InspectorReviewActions } from "./inspector-review-actions"
import {
  InspectorDeleteButton,
  InspectorReclassifyActions,
} from "./transaction-inspector-sections"
import { TransactionFormFields } from "@/components/transactions/transaction-form"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import {
  type Review,
  type useTransactionInspector,
} from "@/hooks/use-transaction-inspector"
import {
  type AccountOption,
  type CategorySummary,
  type TagSummary,
} from "@/lib/api/types.generated"

function InspectorConvertCurrencyCheckbox({
  show,
  checked,
  disabled,
  localCurrency,
  onChange,
}: {
  show: boolean
  checked: boolean
  disabled: boolean
  localCurrency: string
  onChange: (checked: boolean) => void
}) {
  if (!show) return null

  return (
    <div className="flex items-center gap-2">
      <Checkbox
        id="convert-local"
        checked={checked}
        disabled={disabled}
        onCheckedChange={(value) => onChange(Boolean(value))}
      />
      <Label htmlFor="convert-local">
        Convert to local currency ({localCurrency})
      </Label>
    </div>
  )
}

function InspectorDetailsFooter({
  canReclassify,
  hasDraft,
  saveDisabled,
  isDeleting,
  onDelete,
  nonTransactionDialogOpen,
  isMarkingNonTransaction,
  onOpenTransferEditor,
  onNonTransactionDialogOpenChange,
  onMarkNonTransaction,
  canAdvance,
  reviewed,
  onMarkReviewed,
  saving,
}: {
  canReclassify: boolean
  hasDraft: boolean
  saveDisabled: boolean
  isDeleting: boolean
  onDelete: () => void
  nonTransactionDialogOpen: boolean
  isMarkingNonTransaction: boolean
  onOpenTransferEditor: () => void
  onNonTransactionDialogOpenChange: (open: boolean) => void
  onMarkNonTransaction: () => void
  canAdvance: boolean
  reviewed: boolean
  onMarkReviewed: () => void
  saving: boolean
}) {
  return (
    <div className="space-y-2 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <InspectorDeleteButton
            disabled={saveDisabled}
            isDeleting={isDeleting}
            onDelete={onDelete}
          />
          <InspectorReclassifyActions
            canReclassify={canReclassify}
            hasDraft={hasDraft}
            saveDisabled={saveDisabled}
            nonTransactionDialogOpen={nonTransactionDialogOpen}
            isMarkingNonTransaction={isMarkingNonTransaction}
            onOpenTransferEditor={onOpenTransferEditor}
            onNonTransactionDialogOpenChange={onNonTransactionDialogOpenChange}
            onMarkNonTransaction={onMarkNonTransaction}
          />
        </div>

        <InspectorReviewActions
          canAdvance={canAdvance}
          reviewed={reviewed}
          saveDisabled={saveDisabled}
          onMarkReviewed={onMarkReviewed}
          saving={saving}
        />
      </div>

      {canReclassify && hasDraft && (
        <p className="text-xs text-muted-foreground">
          Save your edits before reclassifying this expense.
        </p>
      )}
    </div>
  )
}

export type InspectorDetailsFormProps = {
  detailFormId: string
  inspector: ReturnType<typeof useTransactionInspector>
  accounts: AccountOption[]
  categories?: CategorySummary[]
  tags?: TagSummary[]
  localCurrency: string
  review: Review
  canReclassify: boolean
  isFormInert: boolean
  nonTransactionDialogOpen: boolean
  onOpenTransferEditor: () => void
  onNonTransactionDialogOpenChange: (open: boolean) => void
}

export function InspectorDetailsForm({
  detailFormId,
  inspector,
  accounts,
  categories,
  tags,
  localCurrency,
  review,
  canReclassify,
  isFormInert,
  nonTransactionDialogOpen,
  onOpenTransferEditor,
  onNonTransactionDialogOpenChange,
}: InspectorDetailsFormProps) {
  const {
    tx,
    isIncome,
    reviewed,
    draft,
    accountId,
    hasDraft,
    amountCurrency,
    saveDisabled,
    editDraft,
    changeRemark,
    changeAccount,
    onSelectedTagIdsChange,
    onDraftTagNamesChange,
    setTagCreatePending,
    formatAmount,
    handleSave,
    handleMarkReviewed,
    deleteTransaction,
    isDeleting,
    markNonTransaction,
    isMarkingNonTransaction,
    isUpdating,
  } = inspector

  return (
    <form id={detailFormId} onSubmit={handleSave} className="space-y-4">
      <TransactionFormFields
        values={{
          remark: draft.remark,
          amount: draft.amount,
          category: draft.category,
          accountId,
          date: draft.date,
          time: draft.time,
        }}
        options={{
          categories,
          accounts,
          tagPicker: {
            tags: tags ?? [],
            selectedTagIds: draft.selectedTagIds,
            onChange: onSelectedTagIdsChange,
            draftTagNames: draft.draftTagNames,
            onDraftTagNamesChange,
            onCreatePendingChange: setTagCreatePending,
            disabled: isFormInert,
          },
        }}
        handlers={{
          onRemarkChange: changeRemark,
          onAmountChange: (value) => editDraft("amount", { amount: value }),
          onCategoryChange: (value) =>
            editDraft("category", { category: value }),
          onAccountChange: changeAccount,
          onDateChange: (value) => editDraft("date", { date: value }),
          onTimeChange: (value) => editDraft("date", { time: value }),
        }}
        meta={{
          remarkRequired: !isIncome,
          remarkPlaceholder: isIncome ? "Income" : "Enter remark",
          currency: amountCurrency,
          amountInputProps: {
            onBlur: formatAmount,
            className: "tabular-nums",
          },
          receivingAccount: isIncome,
          missingAccountLabel:
            tx.account_id === accountId ? tx.account_name : null,
          paymentMethod: tx.payment_method_raw,
          dateLabel: "Occurred date and time",
          inert: isFormInert,
          validFields: draft.magicChangedFields,
        }}
      />

      <InspectorConvertCurrencyCheckbox
        show={Boolean(tx.isForeignCurrency) && !isIncome}
        checked={draft.convertToLocalCurrency}
        disabled={review.pending}
        localCurrency={localCurrency}
        onChange={(convertToLocalCurrency) =>
          editDraft("conversion", { convertToLocalCurrency })
        }
      />

      <InspectorDetailsFooter
        canReclassify={canReclassify}
        hasDraft={hasDraft}
        saveDisabled={saveDisabled}
        isDeleting={isDeleting}
        onDelete={deleteTransaction}
        nonTransactionDialogOpen={nonTransactionDialogOpen}
        isMarkingNonTransaction={isMarkingNonTransaction}
        onOpenTransferEditor={onOpenTransferEditor}
        onNonTransactionDialogOpenChange={onNonTransactionDialogOpenChange}
        onMarkNonTransaction={markNonTransaction}
        canAdvance={review.next}
        reviewed={reviewed}
        onMarkReviewed={handleMarkReviewed}
        saving={isUpdating}
      />
    </form>
  )
}
