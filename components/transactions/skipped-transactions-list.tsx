"use client"

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ChevronDownIcon } from "lucide-react"
import { CategoryBadge } from "@/components/categories/category-badge"
import { PaginationControls } from "@/components/pagination-controls"
import { TransactionListErrorAlert } from "@/components/transactions/transaction-list-error-alert"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useNumberFormat } from "@/hooks/use-number-format"
import { categoriesQuery } from "@/lib/api/categories"
import { skippedEmailBodyQuery } from "@/lib/api/triage"
import {
  type ApplyTriageVerdictInput,
  type GhostRowItem,
} from "@/lib/api/types.generated"
import { buildCategoryIconMap } from "@/lib/categories"
import { formatMinorCurrency, formatUtcInTimezone } from "@/lib/format"
import { type NumberFormatConfig } from "@/lib/number-format"

type SkippedTransactionsData = {
  rows: GhostRowItem[]
  timezone?: string | null
  isLoading: boolean
  errorMessage: string | null
}

type SkippedTransactionsTriageState = {
  withoutDraft: boolean
  triageError: string | null
  pendingTriageVerdict: Pick<
    ApplyTriageVerdictInput,
    "emailId" | "action"
  > | null
  isUndoing: boolean
}

type SkippedTransactionsPagination = {
  page: number
  totalPages: number
  onPageChange: (page: number) => void
}

type SkippedTransactionsActions = {
  onWithoutDraftChange: (value: boolean) => void
  onCardPayment: (row: GhostRowItem) => void
  onTriageVerdict: (
    emailId: string,
    action: ApplyTriageVerdictInput["action"]
  ) => void
  onRetry?: () => void
}

function formatGhostTitle(ghost: GhostRowItem): string {
  return (
    ghost.merchant_raw?.trim() || ghost.subject.trim() || ghost.sender_email
  )
}

function formatGhostFramingLine(ghost: GhostRowItem, title: string): string {
  const bodyCue = ghost.triage_body_cue.trim()
  if (bodyCue) return bodyCue
  const subjectSubtitle = ghost.subject.trim()
  return subjectSubtitle && subjectSubtitle !== title ? subjectSubtitle : ""
}

function formatGhostAccountLabel(ghost: GhostRowItem): string {
  if (ghost.account_name) return ghost.account_name
  if (ghost.payment_method_raw) {
    return `Unassigned (${ghost.payment_method_raw})`
  }
  return "Unassigned"
}

function getPendingRowAction(
  pendingTriageVerdict: Pick<
    ApplyTriageVerdictInput,
    "emailId" | "action"
  > | null,
  emailId: string
): ApplyTriageVerdictInput["action"] | null {
  return pendingTriageVerdict?.emailId === emailId
    ? pendingTriageVerdict.action
    : null
}

function SkippedTriageVerdictButtons({
  emailId,
  isTriageBusy,
  pendingAction,
  onTriageVerdict,
}: {
  emailId: string
  isTriageBusy: boolean
  pendingAction: ApplyTriageVerdictInput["action"] | null
  onTriageVerdict: (
    emailId: string,
    action: ApplyTriageVerdictInput["action"]
  ) => void
}) {
  return (
    <>
      <Button
        type="button"
        size="xs"
        variant="default"
        disabled={isTriageBusy}
        onClick={() => onTriageVerdict(emailId, "promote")}
      >
        {pendingAction === "promote" ? "Adding..." : "Add to ledger"}
      </Button>
      <Button
        type="button"
        size="xs"
        variant="outline"
        disabled={isTriageBusy}
        onClick={() => onTriageVerdict(emailId, "ignore")}
      >
        {pendingAction === "ignore" ? "Ignoring..." : "Always ignore"}
      </Button>
    </>
  )
}

function SkippedRowActions({
  ghost,
  withoutDraft,
  isTriageBusy,
  pendingTriageVerdict,
  onCardPayment,
  onTriageVerdict,
}: {
  ghost: GhostRowItem
  withoutDraft: boolean
  isTriageBusy: boolean
  pendingTriageVerdict: Pick<
    ApplyTriageVerdictInput,
    "emailId" | "action"
  > | null
  onCardPayment: (row: GhostRowItem) => void
  onTriageVerdict: (
    emailId: string,
    action: ApplyTriageVerdictInput["action"]
  ) => void
}) {
  const pendingAction = getPendingRowAction(
    pendingTriageVerdict,
    ghost.email_id
  )

  return (
    <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
      <Button
        type="button"
        size="xs"
        variant="outline"
        disabled={isTriageBusy}
        onClick={() => onCardPayment(ghost)}
      >
        Mark as card payment
      </Button>
      {!withoutDraft && (
        <SkippedTriageVerdictButtons
          emailId={ghost.email_id}
          isTriageBusy={isTriageBusy}
          pendingAction={pendingAction}
          onTriageVerdict={onTriageVerdict}
        />
      )}
    </div>
  )
}

function SkippedEmailPreview({ emailId }: { emailId: string }) {
  const [open, setOpen] = useState(false)
  const body = useQuery(skippedEmailBodyQuery(emailId, open))

  return (
    <div className="col-span-full min-w-0 space-y-2">
      <Button
        type="button"
        size="xs"
        variant="ghost"
        className="-ml-2.5 text-muted-foreground"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <ChevronDownIcon aria-hidden className={open ? "rotate-180" : ""} />
        {open ? "Hide email" : "Show email"}
      </Button>
      {open && body.isPending && (
        <p role="status" className="text-xs text-muted-foreground">
          Loading email…
        </p>
      )}
      {open && body.isError && (
        <div className="flex items-center gap-2">
          <p role="alert" className="text-xs text-destructive">
            {body.error.message}
          </p>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => void body.refetch()}
          >
            Retry
          </Button>
        </div>
      )}
      {open && body.isSuccess && (
        <div
          role="group"
          aria-label="Email body"
          tabIndex={body.data.cleanedText ? 0 : undefined}
          className="max-h-56 overflow-auto rounded-md border bg-muted/30 p-3 text-sm wrap-anywhere whitespace-pre-wrap outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {body.data.cleanedText || "No email body available."}
        </div>
      )}
    </div>
  )
}

function SkippedTransactionRow({
  ghost,
  categoryIcon,
  timezone,
  numberFormat,
  withoutDraft,
  isTriageBusy,
  pendingTriageVerdict,
  onCardPayment,
  onTriageVerdict,
}: {
  ghost: GhostRowItem
  categoryIcon: string | undefined
  timezone?: string | null
  numberFormat: NumberFormatConfig
  withoutDraft: boolean
  isTriageBusy: boolean
  pendingTriageVerdict: Pick<
    ApplyTriageVerdictInput,
    "emailId" | "action"
  > | null
  onCardPayment: (row: GhostRowItem) => void
  onTriageVerdict: (
    emailId: string,
    action: ApplyTriageVerdictInput["action"]
  ) => void
}) {
  const ghostTitle = formatGhostTitle(ghost)
  const framingLine = formatGhostFramingLine(ghost, ghostTitle)
  const formattedAmount = withoutDraft
    ? null
    : formatMinorCurrency(ghost.amount_minor, ghost.currency, numberFormat)
  const statusLabel = ghost.isForeignCurrency
    ? `Foreign (${ghost.currency}) · Not imported`
    : "Not imported"

  return (
    <li>
      <div className="grid grid-cols-1 gap-x-3 gap-y-2 rounded-xl border border-dashed border-input bg-muted/35 p-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate font-semibold text-foreground">
              {ghostTitle}
            </span>
            {ghost.category && (
              <CategoryBadge category={ghost.category} icon={categoryIcon} />
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {formatGhostAccountLabel(ghost)}{" "}
            {ghost.occurred_at_utc && (
              <>· {formatUtcInTimezone(ghost.occurred_at_utc, timezone)} </>
            )}
            · {ghost.sender_email}
          </p>
          {framingLine && (
            <p className="text-xs text-muted-foreground">{framingLine}</p>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:items-end sm:text-right">
          <div>
            <span className="block font-semibold break-all tabular-nums">
              {formattedAmount}
            </span>
            <span className="block text-xs text-muted-foreground">
              {statusLabel}
            </span>
          </div>
          <SkippedRowActions
            ghost={ghost}
            withoutDraft={withoutDraft}
            isTriageBusy={isTriageBusy}
            pendingTriageVerdict={pendingTriageVerdict}
            onCardPayment={onCardPayment}
            onTriageVerdict={onTriageVerdict}
          />
        </div>
        <SkippedEmailPreview emailId={ghost.email_id} />
      </div>
    </li>
  )
}

function SkippedTransactionsBody({
  rows,
  timezone,
  numberFormat,
  isLoading,
  errorMessage,
  withoutDraft,
  pendingTriageVerdict,
  isUndoing,
  categoryIconMap,
  onCardPayment,
  onTriageVerdict,
  onRetry,
}: {
  rows: GhostRowItem[]
  timezone?: string | null
  numberFormat: NumberFormatConfig
  isLoading: boolean
  errorMessage: string | null
  withoutDraft: boolean
  pendingTriageVerdict: Pick<
    ApplyTriageVerdictInput,
    "emailId" | "action"
  > | null
  isUndoing: boolean
  categoryIconMap: Map<string, string>
  onCardPayment: (row: GhostRowItem) => void
  onTriageVerdict: (
    emailId: string,
    action: ApplyTriageVerdictInput["action"]
  ) => void
  onRetry?: () => void
}) {
  if (isLoading) {
    return (
      <div className="space-y-3" role="status">
        <span className="sr-only">Loading skipped emails</span>
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    )
  }

  if (errorMessage) {
    return (
      <TransactionListErrorAlert message={errorMessage} onRetry={onRetry} />
    )
  }

  if (rows.length === 0) {
    return (
      <p
        className="py-8 text-center text-sm text-muted-foreground"
        role="status"
      >
        No skipped emails to review.
      </p>
    )
  }

  const isTriageBusy = pendingTriageVerdict !== null || isUndoing

  return (
    <ul className="space-y-2">
      {rows.map((ghost) => (
        <SkippedTransactionRow
          key={ghost.email_id}
          ghost={ghost}
          categoryIcon={
            ghost.category ? categoryIconMap.get(ghost.category) : undefined
          }
          timezone={timezone}
          numberFormat={numberFormat}
          withoutDraft={withoutDraft}
          isTriageBusy={isTriageBusy}
          pendingTriageVerdict={pendingTriageVerdict}
          onCardPayment={onCardPayment}
          onTriageVerdict={onTriageVerdict}
        />
      ))}
    </ul>
  )
}

export function SkippedTransactionsList({
  data,
  triage,
  pagination,
  actions,
}: {
  data: SkippedTransactionsData
  triage: SkippedTransactionsTriageState
  pagination: SkippedTransactionsPagination
  actions: SkippedTransactionsActions
}) {
  const { rows, timezone, isLoading, errorMessage } = data
  const { withoutDraft, triageError, pendingTriageVerdict, isUndoing } = triage
  const { page, totalPages, onPageChange } = pagination
  const { onWithoutDraftChange, onCardPayment, onTriageVerdict, onRetry } =
    actions
  const categories = useQuery(categoriesQuery())
  const numberFormat = useNumberFormat()
  const categoryIconMap = useMemo(
    () => buildCategoryIconMap(categories.data),
    [categories.data]
  )

  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Skipped email views"
            className="flex flex-wrap gap-2"
          >
            <Button
              type="button"
              size="sm"
              variant={withoutDraft ? "outline" : "default"}
              aria-pressed={!withoutDraft}
              onClick={() => onWithoutDraftChange(false)}
            >
              Ready to add
            </Button>
            <Button
              type="button"
              size="sm"
              variant={withoutDraft ? "default" : "outline"}
              aria-pressed={withoutDraft}
              onClick={() => onWithoutDraftChange(true)}
            >
              Needs details
            </Button>
          </div>
          {!withoutDraft && (
            <p className="text-xs text-muted-foreground">
              &ldquo;Always ignore&rdquo; saves a sender/template rule (undoable
              for 12s).
            </p>
          )}
        </div>
        {triageError && (
          <Alert variant="destructive">
            <AlertDescription>{triageError}</AlertDescription>
          </Alert>
        )}
        <SkippedTransactionsBody
          rows={rows}
          timezone={timezone}
          numberFormat={numberFormat}
          isLoading={isLoading}
          errorMessage={errorMessage}
          withoutDraft={withoutDraft}
          pendingTriageVerdict={pendingTriageVerdict}
          isUndoing={isUndoing}
          categoryIconMap={categoryIconMap}
          onCardPayment={onCardPayment}
          onTriageVerdict={onTriageVerdict}
          onRetry={onRetry}
        />
      </CardContent>

      {totalPages > 1 && (
        <CardFooter className="flex flex-wrap items-center justify-end gap-2 border-t pt-4 text-xs text-muted-foreground">
          <PaginationControls
            page={page}
            totalPages={totalPages}
            isLoading={isLoading}
            onPageChange={onPageChange}
          />
        </CardFooter>
      )}
    </Card>
  )
}
