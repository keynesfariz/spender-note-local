import { DestructiveConfirmationContent } from "@/components/destructive-confirmation-content"
import { IconTooltip } from "@/components/icon-tooltip"
import { MagicEnrichControl } from "@/components/transactions/magic-enrich"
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useNumberFormat } from "@/hooks/use-number-format"
import { getAccountTypeBadgeClass } from "@/lib/account-type-badge"
import { type TransactionInspectorView } from "@/lib/api/types.generated"
import {
  formatTransactionAmount,
  formatUtcInTimezone,
  transactionKindLabel,
} from "@/lib/format"
import { EllipsisIcon, Trash2Icon } from "lucide-react"
import { SourceEmail } from "./transaction-source-email"

export function InspectorDeleteButton({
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

export function InspectorSummaryHeader({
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
  const numberFormat = useNumberFormat()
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
          {formatTransactionAmount(tx, numberFormat)}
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

export function InspectorSourceTabContent({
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

export function InspectorReclassifyActions({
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

export function InspectorAlerts({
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

export function InspectorTransferDetails({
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

export function InspectorTransferDialog({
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
