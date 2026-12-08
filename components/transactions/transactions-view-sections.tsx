"use client"

import { CheckCircle2Icon, Clock3Icon } from "lucide-react"
import dynamic from "next/dynamic"
import Link from "next/link"

import { preloadAddTransactionDialog } from "@/components/transactions/transaction-ledger-dialogs"
import {
  getQueryErrorMessage,
  type useSkippedTabQuery,
} from "@/components/transactions/transactions-view-hooks"
import type { TransferTarget } from "@/components/transfer/transfer-draft"
import { Button, buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { useTriageVerdict } from "@/hooks/use-triage-verdict"
import { yearMonthToDateRange } from "@/lib/format"
import { clampPage } from "@/lib/transaction-ledger"

const SkippedTransactionsList = dynamic(
  () =>
    import("@/components/transactions/skipped-transactions-list").then(
      (mod) => mod.SkippedTransactionsList
    ),
  { loading: () => <Skeleton className="h-48 w-full" /> }
)

export function preloadSkippedTransactionsList() {
  void import("@/components/transactions/skipped-transactions-list").catch(
    () => {}
  )
}

export function ReviewStatusToggleButton({
  unreviewedOnly,
  allInRangeReviewed,
  unreviewedInRangeCount,
  onToggle,
}: {
  unreviewedOnly: boolean
  allInRangeReviewed: boolean
  unreviewedInRangeCount: number
  onToggle: () => void
}) {
  return (
    <Button
      type="button"
      variant={unreviewedOnly ? "secondary" : "ghost"}
      aria-pressed={unreviewedOnly}
      onClick={onToggle}
    >
      {allInRangeReviewed ? (
        <>
          <CheckCircle2Icon
            className="size-3.5 text-primary"
            aria-hidden="true"
          />
          <span>All reviewed</span>
        </>
      ) : unreviewedInRangeCount > 0 ? (
        <>
          <Clock3Icon
            className="size-3.5 text-credit-foreground"
            aria-hidden="true"
          />
          <span>{unreviewedInRangeCount} need review</span>
        </>
      ) : (
        <span className="text-muted-foreground">Needs review</span>
      )}
    </Button>
  )
}

export function EmptyLedgerActions({
  isAllDates,
  hasActiveFilters,
  todayStr,
  onSelectRange,
  onToggleAllDates,
  onResetFilters,
}: {
  isAllDates: boolean
  hasActiveFilters: boolean
  todayStr: string
  onSelectRange: (range: { from: string; to: string }) => void
  onToggleAllDates: () => void
  onResetFilters: () => void
}) {
  return (
    <>
      {!isAllDates && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            const range = yearMonthToDateRange(todayStr.slice(0, 7))
            if (range) onSelectRange(range)
          }}
        >
          View this month
        </Button>
      )}
      {!isAllDates && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onToggleAllDates}
        >
          Show all dates
        </Button>
      )}
      {hasActiveFilters && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onResetFilters}
        >
          Reset filters
        </Button>
      )}
    </>
  )
}

export function TransactionsPageActions({
  onOpenAddDialog,
}: {
  onOpenAddDialog: () => void
}) {
  return (
    <>
      <Link
        href="/import"
        className={buttonVariants({
          variant: "secondary",
          size: "sm",
        })}
      >
        Manual Import
      </Link>
      <Button
        type="button"
        size="sm"
        onPointerEnter={preloadAddTransactionDialog}
        onFocus={preloadAddTransactionDialog}
        onClick={onOpenAddDialog}
      >
        Add transaction
      </Button>
    </>
  )
}

export function SkippedTabPanel({
  skippedQuery,
  timezone,
  withoutDraft,
  triage,
  effectiveSkippedPage,
  skippedTotalPages,
  onSyncSkippedPage,
  onWithoutDraftChange,
  onCardPayment,
}: {
  skippedQuery: ReturnType<typeof useSkippedTabQuery>["skippedQuery"]
  timezone: string | null | undefined
  withoutDraft: boolean
  triage: ReturnType<typeof useTriageVerdict>
  effectiveSkippedPage: number
  skippedTotalPages: number
  onSyncSkippedPage: (page: number) => void
  onWithoutDraftChange: (value: boolean) => void
  onCardPayment: (targets: TransferTarget[]) => void
}) {
  return (
    <SkippedTransactionsList
      data={{
        rows: skippedQuery.data?.items ?? [],
        timezone,
        isLoading: skippedQuery.isPending || skippedQuery.isPlaceholderData,
        errorMessage: getQueryErrorMessage(
          skippedQuery.isError,
          skippedQuery.error,
          "Failed to load skipped emails."
        ),
      }}
      triage={{
        withoutDraft,
        triageError: triage.triageError,
        pendingTriageVerdict: triage.pendingVerdict,
        isUndoing: triage.isUndoing,
      }}
      pagination={{
        page: effectiveSkippedPage,
        totalPages: skippedTotalPages,
        onPageChange: (page) =>
          onSyncSkippedPage(clampPage(page, skippedTotalPages)),
      }}
      actions={{
        onWithoutDraftChange: (value) => {
          onWithoutDraftChange(value)
          onSyncSkippedPage(1)
        },
        onCardPayment: (row) =>
          onCardPayment([
            {
              title: row.subject || row.sender_email,
              skippedEmailId: row.email_id,
              amountMinor: row.amount_minor,
              currency: row.currency,
              occurredAtUtc: row.occurred_at_utc,
              cardPayment: true,
            },
          ]),
        onTriageVerdict: (emailId, action) =>
          triage.applyVerdict({ emailId, action }),
        onRetry: () => void skippedQuery.refetch(),
      }}
    />
  )
}
