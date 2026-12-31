import { CategoryBadge } from "@/components/categories/category-badge"
import { IconTooltip } from "@/components/icon-tooltip"
import { ReviewedIcon } from "@/components/transactions/reviewed"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Separator } from "@/components/ui/separator"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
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
  StickyNoteIcon,
} from "lucide-react"
import { memo, useRef, type ReactNode } from "react"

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

function RowIconTooltip({
  label,
  className,
  onActivate,
  children,
}: {
  label: string
  className: string
  onActivate: () => void
  children: ReactNode
}) {
  return (
    <IconTooltip label={label}>
      <span
        aria-hidden="true"
        onClick={onActivate}
        className={`pointer-events-auto relative z-20 ${className}`}
      >
        {children}
      </span>
    </IconTooltip>
  )
}

const NOTE_SCROLL_KEYS: ReadonlySet<string> = new Set([
  "ArrowDown",
  "ArrowUp",
  "PageDown",
  "PageUp",
  "Home",
  "End",
])

function scrollNoteRegion(region: HTMLElement, key: string): boolean {
  if (!NOTE_SCROLL_KEYS.has(key)) return false
  const maxScroll = Math.max(0, region.scrollHeight - region.clientHeight)
  if (maxScroll <= 0) return false

  const page = Math.max(region.clientHeight * 0.8, 40)
  let next = region.scrollTop
  switch (key) {
    case "ArrowDown":
      next += 32
      break
    case "ArrowUp":
      next -= 32
      break
    case "PageDown":
      next += page
      break
    case "PageUp":
      next -= page
      break
    case "Home":
      next = 0
      break
    case "End":
      next = maxScroll
      break
    default:
      return false
  }
  region.scrollTop = Math.max(0, Math.min(maxScroll, next))
  return true
}

function TransactionNoteIndicator({
  txId,
  note,
  label,
  onOpenNote,
}: {
  txId: string
  note: string
  label: string
  onOpenNote: (id: string) => void
}) {
  const noteRegionRef = useRef<HTMLDivElement>(null)

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={label}
            onClick={() => onOpenNote(txId)}
            onKeyDown={(event) => {
              const noteRegion = noteRegionRef.current
              if (noteRegion && scrollNoteRegion(noteRegion, event.key)) {
                event.preventDefault()
              }
            }}
            className="pointer-events-auto relative z-20 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <StickyNoteIcon className="size-3.5" aria-hidden="true" />
          </Button>
        }
      />
      <TooltipContent
        side="top"
        align="start"
        className="flex flex-col items-stretch gap-1.5 rounded-xl px-3 py-2 whitespace-normal"
      >
        <div
          ref={noteRegionRef}
          data-slot="note-tooltip-note"
          className="max-h-48 overflow-y-auto overscroll-contain wrap-break-word whitespace-pre-wrap"
        >
          {note}
        </div>
        <span
          data-slot="note-tooltip-hint"
          className="shrink-0 text-xs text-background/70"
        >
          Click to open full note
        </span>
      </TooltipContent>
    </Tooltip>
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
  onOpenTransactionNote,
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
  onOpenTransactionNote: (id: string) => void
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
  const rowSubject = `${kindLabel.toLowerCase()} ${title} (${formattedAmount})`
  const note = tx.note ?? ""
  const hasNote = note.trim().length > 0

  return (
    <li>
      {separated && <Separator className="my-1" />}
      <div
        data-selected={isSelected}
        className="relative flex items-center gap-2 rounded-xl p-3 transition-colors hover:bg-muted/70 data-[selected=true]:bg-secondary/60 data-[selected=true]:hover:bg-secondary"
      >
        <Checkbox
          aria-label={`Select ${rowSubject}`}
          checked={isSelected}
          className="relative z-20"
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
          aria-label={`Inspect ${rowSubject}${editedSuffix}`}
          onClick={() => onSelectTransaction(tx.id)}
          className="absolute inset-0 z-10 h-full w-full rounded-xl p-0 hover:bg-transparent dark:hover:bg-transparent"
        />
        <span className="pointer-events-none grid min-w-0 flex-1 grid-cols-1 items-center gap-x-4 gap-y-1 px-2 text-left font-normal whitespace-normal sm:grid-cols-[minmax(0,1fr)_auto]">
          <span className="min-w-0 space-y-1">
            <span className="flex min-w-0 items-center gap-2">
              <RowIconTooltip
                label={kindLabel}
                className={`inline-flex size-5 shrink-0 items-center justify-center rounded-md ${presentation.iconClass}`}
                onActivate={() => onSelectTransaction(tx.id)}
              >
                <KindIcon className="size-3.5" aria-hidden="true" />
              </RowIconTooltip>
              <span className="truncate font-semibold">{title}</span>
              {hasNote && (
                <TransactionNoteIndicator
                  txId={tx.id}
                  note={note}
                  label={`Open note for ${rowSubject}`}
                  onOpenNote={onOpenTransactionNote}
                />
              )}
              {tx.manual_override === 1 && (
                <RowIconTooltip
                  label="Edited"
                  className="text-muted-foreground"
                  onActivate={() => onSelectTransaction(tx.id)}
                >
                  <PencilIcon className="size-3" aria-hidden="true" />
                </RowIconTooltip>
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
        </span>
        <span className="relative z-20">
          <TransactionReviewControl
            txId={tx.id}
            title={title}
            reviewed={tx.reviewed}
            actionsDisabled={actionsDisabled}
            onMarkReviewed={onMarkReviewed}
          />
        </span>
      </div>
    </li>
  )
})
