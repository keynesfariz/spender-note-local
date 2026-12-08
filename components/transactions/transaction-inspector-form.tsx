import { useQuery } from "@tanstack/react-query"
import { EllipsisIcon, Trash2Icon } from "lucide-react"
import { useId, useState, type Ref } from "react"
import { IconTooltip } from "@/components/icon-tooltip"
import { MagicEnrichControl } from "@/components/transactions/magic-enrich"
import { DestructiveConfirmationContent } from "@/components/destructive-confirmation-content"
import { InspectorReviewActions } from "./inspector-review-actions"
import {
  TransactionForm,
  TransactionFormFields,
} from "@/components/transactions/transaction-form"
import { TransferFormDialog } from "@/components/transfer/transfer-form-dialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { getAccountTypeBadgeClass } from "@/lib/account-type-badge"
import { getErrorMessage } from "@/lib/errors"
import {
  useTransactionInspector,
  type NavigationGuard,
  type Review,
} from "@/hooks/use-transaction-inspector"
import { categoriesQuery } from "@/lib/api/categories"
import { tagsQuery } from "@/lib/api/tags"
import { transactionInspectorQuery } from "@/lib/api/transaction-inspector"
import {
  type AccountOption,
  type CategorySummary,
  type TagSummary,
  type TransactionInspectorView,
} from "@/lib/api/types.generated"
import {
  formatTransactionAmount,
  formatUtcInTimezone,
  transactionKindLabel,
} from "@/lib/format"
import { SourceEmail } from "./transaction-source-email"

export type { NavigationGuard, Review }

type InspectorProps = {
  transactionId: string
  accounts: AccountOption[]
  localCurrency: string
  timezone: string | null | undefined
  onTransactionMutated?: () => void
  review: Review
  navigationGuard: Ref<NavigationGuard>
}

export function InspectorBody(props: InspectorProps) {
  const detailQuery = useQuery(
    transactionInspectorQuery(props.transactionId, props.review.neighborScope)
  )
  const { data: categories } = useQuery(categoriesQuery())
  const { data: tags } = useQuery(tagsQuery())
  if (detailQuery.isPending) {
    return (
      <div className="space-y-3 py-4">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    )
  }

  const detail = detailQuery.data
  if (!detail) {
    return (
      <Alert variant="destructive">
        <AlertDescription>
          {getErrorMessage(detailQuery.error, "Transaction not found.")}
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <InspectorForm
      key={detail.transaction.id}
      {...props}
      detail={detail}
      categories={categories}
      tags={tags}
    />
  )
}

function InspectorDeleteButton({
  disabled,
  isDeleting,
  onDelete,
}: {
  disabled: boolean
  isDeleting: boolean
  onDelete: () => void
}) {
  return (
    <AlertDialog>
      <IconTooltip label="Delete transaction">
        <AlertDialogTrigger
          render={
            <Button
              type="button"
              variant="destructive"
              size="icon-sm"
              aria-label="Delete transaction"
              disabled={disabled}
            />
          }
        >
          <Trash2Icon className="size-4" aria-hidden="true" />
        </AlertDialogTrigger>
      </IconTooltip>
      <DestructiveConfirmationContent
        title="Delete this transaction?"
        description="This permanently deletes the transaction and marks any linked source emails as dismissed."
        confirmLabel="Delete forever"
        confirmDisabled={isDeleting}
        onConfirm={onDelete}
      />
    </AlertDialog>
  )
}

function InspectorSummaryHeader({
  tx,
  isTransfer,
  accountType,
  timezone,
  sourceCount,
  isEnriching,
  saveDisabled,
  magicStatus,
  onMagicEnrich,
}: {
  tx: TransactionInspectorView["transaction"]
  isTransfer: boolean
  accountType?: string
  timezone: string | null | undefined
  sourceCount: number
  isEnriching: boolean
  saveDisabled: boolean
  magicStatus: string | null
  onMagicEnrich: () => void
}) {
  const emailNoun = sourceCount === 1 ? "attached email" : "attached emails"
  const accountLabel = isTransfer
    ? `${tx.account_name} → ${tx.destination_account_name}`
    : tx.account_name

  return (
    <div className="-mx-5 space-y-3 border-b bg-summary px-5 py-3.5 sm:-mx-6 sm:px-6">
      <div className="space-y-0.5">
        <p className="truncate text-sm text-muted-foreground">
          {tx.remark} · {transactionKindLabel(tx.kind)}
        </p>
        <p className="font-heading text-2xl font-semibold tracking-tight text-foreground tabular-nums">
          {formatTransactionAmount(tx)}
        </p>
        <p className="text-xs text-muted-foreground">
          {formatUtcInTimezone(tx.occurred_at_utc, timezone)}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        {tx.account_name ? (
          <Badge className={getAccountTypeBadgeClass(accountType)}>
            {accountLabel}
          </Badge>
        ) : (
          <span className="text-xs text-muted-foreground">Unassigned</span>
        )}
        {!isTransfer && sourceCount >= 1 && (
          <MagicEnrichControl
            isEnriching={isEnriching}
            disabled={saveDisabled}
            onClick={onMagicEnrich}
            description={`Fill remark, category, tags, date, time, and note from ${sourceCount} ${emailNoun}.`}
            statusMessage={magicStatus}
          />
        )}
      </div>
    </div>
  )
}

function InspectorSourceTabContent({
  detail,
  isTransfer,
  isIncome,
  timezone,
  saveDisabled,
  onSplitSource,
}: {
  detail: TransactionInspectorView
  isTransfer: boolean
  isIncome: boolean
  timezone: string | null | undefined
  saveDisabled: boolean
  onSplitSource: (emailId: string) => void
}) {
  const tx = detail.transaction
  const canSplit = !isTransfer && !isIncome && detail.sources.length > 1
  const showLockedWarning = canSplit && tx.manual_override === 1

  return (
    <>
      {showLockedWarning && (
        <Alert>
          <AlertDescription>
            This transaction has a locked amount (edited or combined). Splitting
            an email creates a separate transaction without reducing this
            transaction&apos;s amount — adjust the amount manually if needed.
          </AlertDescription>
        </Alert>
      )}
      <ul className="space-y-3">
        {detail.sources.map((source) => (
          <li key={source.id}>
            <SourceEmail
              source={source}
              transactionId={tx.id}
              timezone={timezone}
              onSplit={
                canSplit ? () => onSplitSource(source.email_id) : undefined
              }
              splitDisabled={saveDisabled}
            />
          </li>
        ))}
      </ul>
    </>
  )
}

function InspectorReclassifyActions({
  canReclassify,
  hasDraft,
  saveDisabled,
  nonTransactionDialogOpen,
  isMarkingNonTransaction,
  onOpenTransferEditor,
  onNonTransactionDialogOpenChange,
  onMarkNonTransaction,
}: {
  canReclassify: boolean
  hasDraft: boolean
  saveDisabled: boolean
  nonTransactionDialogOpen: boolean
  isMarkingNonTransaction: boolean
  onOpenTransferEditor: () => void
  onNonTransactionDialogOpenChange: (open: boolean) => void
  onMarkNonTransaction: () => void
}) {
  if (!canReclassify) return null

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="More actions"
              disabled={saveDisabled || hasDraft}
            />
          }
        >
          <EllipsisIcon className="size-4" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start">
          <DropdownMenuItem onClick={onOpenTransferEditor}>
            Mark as card payment
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => onNonTransactionDialogOpenChange(true)}
          >
            Mark as non-transaction
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog
        open={nonTransactionDialogOpen}
        onOpenChange={onNonTransactionDialogOpenChange}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark as non-transaction?</AlertDialogTitle>
            <AlertDialogDescription>
              Use this for a statement notice or another email that did not
              record a movement of money. The expense will be removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isMarkingNonTransaction}
              onClick={onMarkNonTransaction}
            >
              Mark as non-transaction
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function InspectorDetailsForm({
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
}: {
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
}) {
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

      {tx.isForeignCurrency && !isIncome && (
        <div className="flex items-center gap-2">
          <Checkbox
            id="convert-local"
            checked={draft.convertToLocalCurrency}
            disabled={review.pending}
            onCheckedChange={(checked) =>
              editDraft("conversion", {
                convertToLocalCurrency: Boolean(checked),
              })
            }
          />
          <Label htmlFor="convert-local">
            Convert to local currency ({localCurrency})
          </Label>
        </div>
      )}

      <div className="space-y-2 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <InspectorDeleteButton
              disabled={saveDisabled}
              isDeleting={isDeleting}
              onDelete={deleteTransaction}
            />
            <InspectorReclassifyActions
              canReclassify={canReclassify}
              hasDraft={hasDraft}
              saveDisabled={saveDisabled}
              nonTransactionDialogOpen={nonTransactionDialogOpen}
              isMarkingNonTransaction={isMarkingNonTransaction}
              onOpenTransferEditor={onOpenTransferEditor}
              onNonTransactionDialogOpenChange={
                onNonTransactionDialogOpenChange
              }
              onMarkNonTransaction={markNonTransaction}
            />
          </div>

          <InspectorReviewActions
            canAdvance={review.next}
            reviewed={reviewed}
            saveDisabled={saveDisabled}
            onMarkReviewed={handleMarkReviewed}
            saving={isUpdating}
          />
        </div>

        {canReclassify && hasDraft && (
          <p className="text-xs text-muted-foreground">
            Save your edits before reclassifying this expense.
          </p>
        )}
      </div>
    </form>
  )
}

function InspectorAlerts({
  formError,
  statusMessage,
}: {
  formError: string | null
  statusMessage: string | null
}) {
  return (
    <>
      {formError && (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}
      <div role="status" className="empty:absolute">
        {statusMessage && (
          <Alert role="presentation">
            <AlertDescription>{statusMessage}</AlertDescription>
          </Alert>
        )}
      </div>
    </>
  )
}

function InspectorTransferDetails({
  saveDisabled,
  isDeleting,
  onEditTransfer,
  onDelete,
}: {
  saveDisabled: boolean
  isDeleting: boolean
  onEditTransfer: () => void
  onDelete: () => void
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" disabled={saveDisabled} onClick={onEditTransfer}>
        Edit transfer
      </Button>
      <InspectorDeleteButton
        disabled={saveDisabled}
        isDeleting={isDeleting}
        onDelete={onDelete}
      />
    </div>
  )
}

function InspectorTransferDialog({
  open,
  tx,
  isTransfer,
  sources,
  timezone,
  onClose,
  onSuccess,
}: {
  open: boolean
  tx: TransactionInspectorView["transaction"]
  isTransfer: boolean
  sources: TransactionInspectorView["sources"]
  timezone: string | null | undefined
  onClose: () => void
  onSuccess: () => void
}) {
  if (!open) return null

  return (
    <TransferFormDialog
      targets={[
        {
          transaction: tx,
          title: tx.remark,
          cardPayment: !isTransfer,
          emailIds: isTransfer
            ? undefined
            : sources.map((source) => source.email_id),
        },
      ]}
      timezone={timezone}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  )
}

function InspectorForm({
  accounts,
  localCurrency,
  timezone,
  onTransactionMutated,
  review,
  navigationGuard,
  detail,
  categories,
  tags,
}: InspectorProps & {
  detail: TransactionInspectorView
  categories?: CategorySummary[]
  tags?: TagSummary[]
}) {
  const [transferEditorOpen, setTransferEditorOpen] = useState(false)
  const [nonTransactionDialogOpen, setNonTransactionDialogOpen] =
    useState(false)
  const detailFormId = useId()
  const inspector = useTransactionInspector({
    detail,
    accounts,
    localCurrency,
    timezone,
    onTransactionMutated,
    review,
    navigationGuard,
    transferEditorOpen,
  })
  const {
    tx,
    isTransfer,
    isIncome,
    reviewed,
    draft,
    isEnriching,
    formError,
    statusMessage,
    saveDisabled,
    editDraft,
    handleMagicEnrich,
    handleMarkReviewed,
    deleteTransaction,
    isDeleting,
    splitSource,
    isUpdating,
  } = inspector

  const accountOption = accounts.find((a) => a.id === tx.account_id)
  const canReclassify = !isIncome && detail.sources.length > 0
  const isFormInert = isEnriching || review.pending
  const sourceTabContent =
    detail.sources.length > 0 ? (
      <InspectorSourceTabContent
        detail={detail}
        isTransfer={isTransfer}
        isIncome={isIncome}
        timezone={timezone}
        saveDisabled={saveDisabled}
        onSplitSource={splitSource}
      />
    ) : undefined

  return (
    <div className="space-y-5">
      <InspectorSummaryHeader
        tx={tx}
        isTransfer={isTransfer}
        accountType={accountOption?.type}
        timezone={timezone}
        sourceCount={detail.sources.length}
        isEnriching={isEnriching}
        saveDisabled={saveDisabled}
        magicStatus={draft.magicStatus}
        onMagicEnrich={handleMagicEnrich}
      />
      <InspectorAlerts formError={formError} statusMessage={statusMessage} />

      <InspectorTransferDialog
        open={transferEditorOpen}
        tx={tx}
        isTransfer={isTransfer}
        sources={detail.sources}
        timezone={timezone}
        onClose={() => setTransferEditorOpen(false)}
        onSuccess={() => {
          onTransactionMutated?.()
          review.close()
        }}
      />

      <TransactionForm
        note={{
          disabled: isTransfer || isFormInert,
          value: draft.note,
          onChange: (value) => editDraft("note", { note: value }),
          valid: draft.magicChangedFields.has("Note"),
        }}
        noteActions={
          isTransfer ? undefined : (
            <InspectorReviewActions
              form={detailFormId}
              canAdvance={review.next}
              reviewed={reviewed}
              saveDisabled={saveDisabled}
              onMarkReviewed={handleMarkReviewed}
              saving={isUpdating}
            />
          )
        }
        details={
          isTransfer ? (
            <InspectorTransferDetails
              saveDisabled={saveDisabled}
              isDeleting={isDeleting}
              onEditTransfer={() => setTransferEditorOpen(true)}
              onDelete={deleteTransaction}
            />
          ) : (
            <InspectorDetailsForm
              detailFormId={detailFormId}
              inspector={inspector}
              accounts={accounts}
              categories={categories}
              tags={tags}
              localCurrency={localCurrency}
              review={review}
              canReclassify={canReclassify}
              isFormInert={isFormInert}
              nonTransactionDialogOpen={nonTransactionDialogOpen}
              onOpenTransferEditor={() => setTransferEditorOpen(true)}
              onNonTransactionDialogOpenChange={setNonTransactionDialogOpen}
            />
          )
        }
        sourceTab={{
          count: detail.sources.length,
          content: sourceTabContent,
        }}
      />
    </div>
  )
}
