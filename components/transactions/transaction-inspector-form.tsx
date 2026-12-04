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
          {detailQuery.error instanceof Error
            ? detailQuery.error.message
            : "Transaction not found."}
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
  const {
    tx,
    isTransfer,
    isIncome,
    reviewed,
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
    formatAmount,
    handleSave,
    handleMagicEnrich,
    handleMarkReviewed,
    deleteTransaction,
    isDeleting,
    markNonTransaction,
    isMarkingNonTransaction,
    splitSource,
    isUpdating,
  } = useTransactionInspector({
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
    remark,
    amount,
    category,
    selectedTagIds,
    draftTagNames,
    date,
    time,
    note,
    convertToLocalCurrency,
    magicStatus,
    magicChangedFields,
  } = draft

  const deleteAction = (
    <AlertDialog>
      <IconTooltip label="Delete transaction">
        <AlertDialogTrigger
          render={
            <Button
              type="button"
              variant="destructive"
              size="icon-sm"
              aria-label="Delete transaction"
              disabled={saveDisabled}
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
        onConfirm={deleteTransaction}
      />
    </AlertDialog>
  )

  const magicEnrichDescription = `Fill remark, category, tags, date, time, and note from ${detail.sources.length} ${detail.sources.length === 1 ? "attached email" : "attached emails"}.`

  const accountOption = accounts.find((a) => a.id === tx.account_id)

  return (
    <div className="space-y-5">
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
            <Badge
              className={
                accountOption?.type === "credit_card"
                  ? "bg-credit text-credit-foreground"
                  : "bg-wallet text-wallet-foreground"
              }
            >
              {isTransfer
                ? `${tx.account_name} → ${tx.destination_account_name}`
                : tx.account_name}
            </Badge>
          ) : (
            <span className="text-xs text-muted-foreground">Unassigned</span>
          )}
          {!isTransfer && detail.sources.length >= 1 && (
            <MagicEnrichControl
              isEnriching={isEnriching}
              disabled={saveDisabled}
              onClick={handleMagicEnrich}
              description={magicEnrichDescription}
              statusMessage={magicStatus}
            />
          )}
        </div>
      </div>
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

      {transferEditorOpen && (
        <TransferFormDialog
          targets={[
            {
              transaction: tx,
              title: tx.remark,
              cardPayment: !isTransfer,
              emailIds: isTransfer
                ? undefined
                : detail.sources.map((source) => source.email_id),
            },
          ]}
          timezone={timezone}
          onClose={() => setTransferEditorOpen(false)}
          onSuccess={() => {
            onTransactionMutated?.()
            review.close()
          }}
        />
      )}

      <TransactionForm
        note={{
          disabled: isTransfer || isEnriching || review.pending,
          value: note,
          onChange: (value) => editDraft("note", { note: value }),
          valid: magicChangedFields.has("Note"),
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
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={saveDisabled}
                onClick={() => setTransferEditorOpen(true)}
              >
                Edit transfer
              </Button>
              {deleteAction}
            </div>
          ) : (
            <form id={detailFormId} onSubmit={handleSave} className="space-y-4">
              <TransactionFormFields
                values={{
                  remark,
                  amount,
                  category,
                  accountId,
                  date,
                  time,
                }}
                options={{
                  categories,
                  accounts,
                  tagPicker: {
                    tags: tags ?? [],
                    selectedTagIds,
                    onChange: onSelectedTagIdsChange,
                    draftTagNames,
                    onDraftTagNamesChange,
                    onCreatePendingChange: setTagCreatePending,
                    disabled: isEnriching || review.pending,
                  },
                }}
                handlers={{
                  onRemarkChange: changeRemark,
                  onAmountChange: (value) =>
                    editDraft("amount", { amount: value }),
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
                  inert: isEnriching || review.pending,
                  validFields: magicChangedFields,
                }}
              />

              {tx.isForeignCurrency && !isIncome && (
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="convert-local"
                    checked={convertToLocalCurrency}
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
                    {deleteAction}
                    {!isIncome && detail.sources.length > 0 && (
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
                          <DropdownMenuItem
                            onClick={() => setTransferEditorOpen(true)}
                          >
                            Mark as card payment
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => setNonTransactionDialogOpen(true)}
                          >
                            Mark as non-transaction
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>

                  <InspectorReviewActions
                    canAdvance={review.next}
                    reviewed={reviewed}
                    saveDisabled={saveDisabled}
                    onMarkReviewed={handleMarkReviewed}
                    saving={isUpdating}
                  />
                </div>

                {!isIncome && detail.sources.length > 0 && hasDraft && (
                  <p className="text-xs text-muted-foreground">
                    Save your edits before reclassifying this expense.
                  </p>
                )}
              </div>

              <AlertDialog
                open={nonTransactionDialogOpen}
                onOpenChange={setNonTransactionDialogOpen}
              >
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      Mark as non-transaction?
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      Use this for a statement notice or another email that did
                      not record a movement of money. The expense will be
                      removed.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      disabled={isMarkingNonTransaction}
                      onClick={markNonTransaction}
                    >
                      Mark as non-transaction
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </form>
          )
        }
        sourceTab={{
          count: detail.sources.length,
          content:
            detail.sources.length > 0 ? (
              <>
                {!isTransfer &&
                  !isIncome &&
                  tx.manual_override === 1 &&
                  detail.sources.length > 1 && (
                    <Alert>
                      <AlertDescription>
                        This transaction has a locked amount (edited or
                        combined). Splitting an email creates a separate
                        transaction without reducing this transaction&apos;s
                        amount — adjust the amount manually if needed.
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
                          !isTransfer && !isIncome && detail.sources.length > 1
                            ? () => splitSource(source.email_id)
                            : undefined
                        }
                        splitDisabled={saveDisabled}
                      />
                    </li>
                  ))}
                </ul>
              </>
            ) : undefined,
        }}
      />
    </div>
  )
}
