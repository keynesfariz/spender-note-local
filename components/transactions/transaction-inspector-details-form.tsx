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
  inspector,
  reclassify,
  canAdvance,
}: {
  inspector: ReturnType<typeof useTransactionInspector>
  reclassify: {
    canReclassify: boolean
    nonTransactionDialogOpen: boolean
    onOpenTransferEditor: () => void
    onNonTransactionDialogOpenChange: (open: boolean) => void
  }
  canAdvance: boolean
}) {
  return (
    <div className="space-y-2 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <InspectorDeleteButton
            disabled={inspector.saveDisabled}
            isDeleting={inspector.isDeleting}
            onDelete={inspector.deleteTransaction}
          />
          <InspectorReclassifyActions
            canReclassify={reclassify.canReclassify}
            hasDraft={inspector.hasDraft}
            saveDisabled={inspector.saveDisabled}
            nonTransactionDialogOpen={reclassify.nonTransactionDialogOpen}
            isMarkingNonTransaction={inspector.isMarkingNonTransaction}
            onOpenTransferEditor={reclassify.onOpenTransferEditor}
            onNonTransactionDialogOpenChange={
              reclassify.onNonTransactionDialogOpenChange
            }
            onMarkNonTransaction={inspector.markNonTransaction}
          />
        </div>

        <InspectorReviewActions
          canAdvance={canAdvance}
          reviewed={inspector.reviewed}
          saveDisabled={inspector.saveDisabled}
          onMarkReviewed={inspector.handleMarkReviewed}
          saving={inspector.isUpdating}
        />
      </div>

      {reclassify.canReclassify && inspector.hasDraft && (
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
    draft,
    accountId,
    amountCurrency,
    editDraft,
    changeRemark,
    changeAccount,
    onSelectedTagIdsChange,
    onDraftTagNamesChange,
    setTagCreatePending,
    formatAmount,
    handleSave,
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
        inspector={inspector}
        reclassify={{
          canReclassify,
          nonTransactionDialogOpen,
          onOpenTransferEditor,
          onNonTransactionDialogOpenChange,
        }}
        canAdvance={review.next}
      />
    </form>
  )
}
