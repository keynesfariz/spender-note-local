import { CategoryBadge } from "@/components/categories/category-badge"
import { IconTooltip } from "@/components/icon-tooltip"
import { ReviewedIcon } from "@/components/transactions/reviewed"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Separator } from "@/components/ui/separator"
import { isTransactionKind, type TransactionKind } from "@/lib/api/transactions"
import { type TransactionListItem } from "@/lib/api/types.generated"
import {
  formatSignedTransactionAmount,
  formatTransactionAmount,
  formatUtcInTimezone,
  transactionKindLabel,
} from "@/lib/format"
import type { NumberFormatConfig } from "@/lib/number-format"
import {
  ArrowDownLeftIcon,
  ArrowLeftRightIcon,
  ArrowUpRightIcon,
  Clock3Icon,
  PencilIcon,
} from "lucide-react"
import { memo, useRef } from "react"

const KIND_PRESENTATION = {
  expense: {
    Icon: ArrowUpRightIcon,
    iconClass: "bg-expense/10 text-expense",
    amountClass: "text-expense",
  },
  income: {
    Icon: ArrowDownLeftIcon,
    iconClass: "bg-income/10 text-income",
    amountClass: "text-income",
  },
  transfer: {
    Icon: ArrowLeftRightIcon,
    iconClass: "bg-muted text-muted-foreground",
    amountClass: "text-muted-foreground",
  },
} satisfies Record<
  TransactionKind,
  { Icon: typeof ArrowUpRightIcon; iconClass: string; amountClass: string }
>

function getKindPresentation(kind: TransactionListItem["kind"]) {
  return KIND_PRESENTATION[isTransactionKind(kind) ? kind : "expense"]
}

function sourceBadgeLabel(tx: TransactionListItem): string {
  if (tx.sourceCount > 1) return `${tx.sourceCount} emails`
  if (tx.sourceCount === 1) return "1 email"
  if (tx.source_type === "manual") return "Manual"
  return "Imported"
}

function formatAccountLabel(tx: TransactionListItem): string {
  if (tx.account_name) return tx.account_name
  if (tx.payment_method_raw) return `Unassigned (${tx.payment_method_raw})`
  return "Unassigned"
}

function TransactionAccountMeta({
  tx,
  accountType,
  timezone,
}: {
  tx: TransactionListItem
  accountType?: string
  timezone: string | null | undefined
}) {
  const accountLabel = formatAccountLabel(tx)
  const badgeClass =
    accountType === "credit_card"
      ? "bg-credit text-credit-foreground"
      : "bg-wallet text-wallet-foreground"

  return (
    <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      {tx.account_name ? (
        <Badge className={badgeClass}>{accountLabel}</Badge>
      ) : (
        <Badge variant="outline" className="text-muted-foreground">
          {accountLabel}
        </Badge>
      )}
      {tx.kind === "transfer" && (
        <span>→ {tx.destination_account_name ?? "Unknown account"}</span>
      )}
      <span>· {formatUtcInTimezone(tx.occurred_at_utc, timezone)}</span>
    </span>
  )
}

function TransactionReviewControl({
  txId,
  title,
  reviewed,
  actionsDisabled,
  onMarkReviewed,
}: {
  txId: string
  title: string
  reviewed: number
  actionsDisabled: boolean
  onMarkReviewed: (ids: string[]) => void
}) {
  if (reviewed === 1) {
    return <ReviewedIcon />
  }

  return (
    <IconTooltip label="Needs review · Mark reviewed">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Mark ${title} as reviewed`}
        disabled={actionsDisabled}
        onClick={() => onMarkReviewed([txId])}
        className="rounded-full bg-credit/70 text-credit-foreground hover:bg-credit"
      >
        <Clock3Icon className="size-4" aria-hidden="true" />
      </Button>
    </IconTooltip>
  )
}

export const TransactionRow = memo(function TransactionRow({
  tx,
  accountType,
  categoryIcon,
  timezone,
  isSelected,
  separated,
  actionsDisabled,
  onToggleRow,
  onSelectTransaction,
  onMarkReviewed,
  numberFormat,
}: {
  tx: TransactionListItem
  accountType?: string
  categoryIcon: string | undefined
  timezone: string | null | undefined
  isSelected: boolean
  separated: boolean
  actionsDisabled: boolean
  numberFormat: NumberFormatConfig
  onToggleRow: (id: string, checked: boolean, shiftKey?: boolean) => void
  onSelectTransaction: (id: string) => void
  onMarkReviewed: (ids: string[]) => void
}) {
  const shiftKeyRef = useRef(false)
  const title = tx.remark
  const kindLabel = transactionKindLabel(tx.kind)
  const presentation = getKindPresentation(tx.kind)
  const KindIcon = presentation.Icon
  const formattedAmount = formatTransactionAmount(tx, numberFormat)
  const signedAmount = formatSignedTransactionAmount(tx, numberFormat)
  const editedSuffix = tx.manual_override === 1 ? ", edited" : ""
  const foreignSuffix = tx.isForeignCurrency
    ? ` · Foreign (${tx.currency})`
    : ""

  return (
    <li>
      {separated && <Separator className="my-1" />}
      <div
        data-selected={isSelected}
        className="flex items-center gap-2 rounded-xl p-3 transition-colors hover:bg-muted/70 data-[selected=true]:bg-secondary/60 data-[selected=true]:hover:bg-secondary"
      >
        <Checkbox
          aria-label={`Select ${kindLabel.toLowerCase()} ${title} (${formattedAmount})`}
          checked={isSelected}
          onPointerDown={(e) => {
            shiftKeyRef.current = e.shiftKey
          }}
          onCheckedChange={(checked) => {
            onToggleRow(tx.id, Boolean(checked), shiftKeyRef.current)
            shiftKeyRef.current = false
          }}
        />
        <Button
          type="button"
          variant="ghost"
          aria-label={`Inspect ${kindLabel.toLowerCase()} ${title} (${formattedAmount})${editedSuffix}`}
          onClick={() => onSelectTransaction(tx.id)}
          className="grid h-auto min-w-0 flex-1 grid-cols-1 items-center gap-x-4 gap-y-1 px-2 text-left font-normal whitespace-normal hover:bg-transparent sm:grid-cols-[minmax(0,1fr)_auto] dark:hover:bg-transparent"
        >
          <span className="min-w-0 space-y-1">
            <span className="flex items-center gap-2">
              <IconTooltip label={kindLabel}>
                <span
                  aria-hidden="true"
                  className={`inline-flex size-5 shrink-0 items-center justify-center rounded-md ${presentation.iconClass}`}
                >
                  <KindIcon className="size-3.5" aria-hidden="true" />
                </span>
              </IconTooltip>
              <span className="truncate font-semibold">{title}</span>
              {tx.manual_override === 1 && (
                <IconTooltip label="Edited">
                  <span className="text-muted-foreground">
                    <PencilIcon className="size-3" aria-hidden="true" />
                  </span>
                </IconTooltip>
              )}
            </span>
            <TransactionAccountMeta
              tx={tx}
              accountType={accountType}
              timezone={timezone}
            />
          </span>
          <span className="flex flex-wrap items-center gap-1.5 sm:col-start-1 sm:row-start-2">
            <CategoryBadge category={tx.category} icon={categoryIcon} />
            {(tx.tags ?? []).map((tag) => (
              <Badge
                key={tag.id}
                variant="outline"
                className="text-muted-foreground"
              >
                #{tag.name}
              </Badge>
            ))}
          </span>
          <span className="min-w-0 sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:text-right">
            <span
              className={`block font-semibold break-all tabular-nums ${presentation.amountClass}`}
            >
              {signedAmount}
            </span>
            <span className="block text-xs text-muted-foreground">
              {sourceBadgeLabel(tx)}
              {foreignSuffix}
            </span>
          </span>
        </Button>
        <TransactionReviewControl
          txId={tx.id}
          title={title}
          reviewed={tx.reviewed}
          actionsDisabled={actionsDisabled}
          onMarkReviewed={onMarkReviewed}
        />
      </div>
    </li>
  )
})
