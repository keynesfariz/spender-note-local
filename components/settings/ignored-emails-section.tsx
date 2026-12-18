"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState } from "react"

import { DebouncedSearchInput } from "@/components/debounced-search-input"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { useNumberFormat } from "@/hooks/use-number-format"
import {
  invalidateTriageRelatedQueries,
  promoteIgnoredEmailApi,
  triageIgnoredEmailsQuery,
} from "@/lib/api/triage"
import {
  type IgnoredEmailItem,
  type SavedSettingsView,
} from "@/lib/api/types.generated"
import { getErrorMessage } from "@/lib/errors"
import { formatMinorCurrency, formatUtcInTimezone } from "@/lib/format"
import type { NumberFormatConfig } from "@/lib/number-format"
import { IgnoredEmailBodyPreview } from "./ignored-email-body"

const ALL_SENDERS = "__all__"
const IGNORED_PAGE_SIZE = 25

function buildSenderSelectItems(
  availableSenders: readonly string[] | undefined,
  senderFilter: string
) {
  const items = [
    { value: ALL_SENDERS, label: "All senders" },
    ...(availableSenders ?? []).map((sender) => ({
      value: sender,
      label: sender,
    })),
  ]
  if (
    senderFilter !== ALL_SENDERS &&
    !items.some((item) => item.value === senderFilter)
  ) {
    items.push({ value: senderFilter, label: senderFilter })
  }
  return items
}

function IgnoredEmailAmountBadge({
  item,
  numberFormat,
}: {
  item: IgnoredEmailItem
  numberFormat: NumberFormatConfig
}) {
  if (item.amount_minor !== null && item.amount_minor > 0 && item.currency) {
    return (
      <Badge variant="secondary" className="tabular-nums">
        {formatMinorCurrency(item.amount_minor, item.currency, numberFormat)}
      </Badge>
    )
  }
  return (
    <Badge variant="outline">
      {item.preLlmSkipped ? "Skipped before extraction" : "No draft amount"}
    </Badge>
  )
}

function formatIgnoredEmailMeta(
  item: IgnoredEmailItem,
  timezone: string | null | undefined
): string {
  const timestamp = formatUtcInTimezone(
    item.occurred_at_utc ?? item.received_at_utc,
    timezone
  )
  return [item.sender_email, timestamp, item.merchant_raw]
    .filter(Boolean)
    .join(" · ")
}

function formatIgnoredEmailPattern(item: IgnoredEmailItem): string {
  const subjectPart = `Pattern: ${item.triage_subject_pattern || "(any)"}`
  return item.triage_body_cue
    ? `${subjectPart} · Cue: ${item.triage_body_cue}`
    : subjectPart
}

function IgnoredEmailRow({
  item,
  timezone,
  numberFormat,
  showSeparator,
  isPromotePending,
  isPromotingThis,
  onPromote,
}: {
  item: IgnoredEmailItem
  timezone: string | null | undefined
  numberFormat: NumberFormatConfig
  showSeparator: boolean
  isPromotePending: boolean
  isPromotingThis: boolean
  onPromote: () => void
}) {
  const metaLine = formatIgnoredEmailMeta(item, timezone)
  const patternLine = formatIgnoredEmailPattern(item)

  return (
    <div>
      {showSeparator && <Separator className="mb-3" />}
      <div className="space-y-2.5 rounded-lg border bg-muted/25 p-3 text-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium wrap-break-word text-foreground">
                {item.subject || "Untitled email"}
              </span>
              <IgnoredEmailAmountBadge
                item={item}
                numberFormat={numberFormat}
              />
            </div>
            <p className="text-xs text-muted-foreground">{metaLine}</p>
            <p className="font-mono text-xs wrap-break-word text-muted-foreground">
              {patternLine}
            </p>
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isPromotePending}
            onClick={onPromote}
          >
            {isPromotingThis ? "Promoting..." : "Promote"}
          </Button>
        </div>

        <IgnoredEmailBodyPreview emailId={item.email_id} />
      </div>
    </div>
  )
}

function IgnoredEmailsPagination({
  clampedPage,
  totalPages,
  totalCount,
  isFetching,
  onPreviousPage,
  onNextPage,
}: {
  clampedPage: number
  totalPages: number
  totalCount: number
  isFetching: boolean
  onPreviousPage: () => void
  onNextPage: () => void
}) {
  const rangeStart = (clampedPage - 1) * IGNORED_PAGE_SIZE + 1
  const rangeEnd = Math.min(clampedPage * IGNORED_PAGE_SIZE, totalCount)

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-xs text-muted-foreground">
      <span>
        Showing {rangeStart}–{rangeEnd} of {totalCount} ignored{" "}
        {totalCount === 1 ? "email" : "emails"}
      </span>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={clampedPage <= 1 || isFetching}
          onClick={onPreviousPage}
        >
          Previous page
        </Button>
        <span className="tabular-nums">
          Page {clampedPage} of {totalPages}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={clampedPage >= totalPages || isFetching}
          onClick={onNextPage}
        >
          Next page
        </Button>
      </div>
    </div>
  )
}

function IgnoredEmailsEmptyState({
  hasActiveFilters,
}: {
  hasActiveFilters: boolean
}) {
  return (
    <p className="py-4 text-sm text-muted-foreground">
      {hasActiveFilters
        ? "No ignored emails match the current filters."
        : "No ignored emails stored right now."}
    </p>
  )
}

function IgnoredEmailsList({
  isPending,
  isError,
  error,
  data,
  page,
  isFetching,
  hasActiveFilters,
  timezone,
  promotingEmailId,
  isPromotePending,
  onPromote,
  onPreviousPage,
  onNextPage,
}: {
  isPending: boolean
  isError: boolean
  error: unknown
  data: { items: readonly IgnoredEmailItem[]; totalCount: number } | undefined
  page: number
  isFetching: boolean
  hasActiveFilters: boolean
  timezone: string | null | undefined
  promotingEmailId: string | undefined
  isPromotePending: boolean
  onPromote: (emailId: string) => void
  onPreviousPage: () => void
  onNextPage: () => void
}) {
  const numberFormat = useNumberFormat()
  if (isPending) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    )
  }

  if (isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>
          {getErrorMessage(error, "Failed to load ignored emails.")}
        </AlertDescription>
      </Alert>
    )
  }

  const { items = [], totalCount = 0 } = data ?? {}
  if (items.length === 0) {
    return <IgnoredEmailsEmptyState hasActiveFilters={hasActiveFilters} />
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / IGNORED_PAGE_SIZE))
  const clampedPage = Math.min(page, totalPages)

  return (
    <div className="space-y-3">
      {items.map((item, idx) => (
        <IgnoredEmailRow
          key={item.email_id}
          item={item}
          timezone={timezone}
          numberFormat={numberFormat}
          showSeparator={idx > 0}
          isPromotePending={isPromotePending}
          isPromotingThis={promotingEmailId === item.email_id}
          onPromote={() => onPromote(item.email_id)}
        />
      ))}

      {totalCount > IGNORED_PAGE_SIZE && (
        <IgnoredEmailsPagination
          clampedPage={clampedPage}
          totalPages={totalPages}
          totalCount={totalCount}
          isFetching={isFetching}
          onPreviousPage={onPreviousPage}
          onNextPage={onNextPage}
        />
      )}
    </div>
  )
}

function IgnoredEmailsFilters({
  search,
  senderFilter,
  senderSelectItems,
  onSearchChange,
  onSenderChange,
}: {
  search: string
  senderFilter: string
  senderSelectItems: readonly { value: string; label: string }[]
  onSearchChange: (value: string) => void
  onSenderChange: (value: string | null) => void
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_16rem]">
      <DebouncedSearchInput
        label="Search ignored emails"
        placeholder="Search sender, subject, merchant, or cue..."
        value={search}
        onSearch={onSearchChange}
      />

      <Select
        items={senderSelectItems}
        value={senderFilter}
        onValueChange={onSenderChange}
      >
        <SelectTrigger
          className="w-full"
          aria-label="Filter ignored emails by sender"
        >
          <SelectValue placeholder="All senders" />
        </SelectTrigger>
        <SelectContent>
          {senderSelectItems.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function resolvePromoteError(mutation: { isError: boolean; error: unknown }) {
  if (!mutation.isError) return null
  return getErrorMessage(mutation.error, "Failed to promote ignored email.")
}

function buildIgnoredQueryInput(filters: {
  sender: string
  search: string
  page: number
}) {
  const trimmedSearch = filters.search.trim()
  const activeSender =
    filters.sender === ALL_SENDERS ? undefined : filters.sender
  return {
    queryInput: {
      senderEmail: activeSender,
      search: trimmedSearch || undefined,
      page: filters.page,
      pageSize: IGNORED_PAGE_SIZE,
    },
    hasActiveFilters: Boolean(activeSender || trimmedSearch),
  }
}

export function IgnoredEmailsSection({
  settings,
}: {
  settings: SavedSettingsView | undefined
}) {
  const queryClient = useQueryClient()
  const [filters, setFilters] = useState({
    sender: ALL_SENDERS,
    search: "",
    page: 1,
  })

  const { queryInput, hasActiveFilters } = buildIgnoredQueryInput(filters)
  const ignoredQuery = useQuery(triageIgnoredEmailsQuery(queryInput))

  const data = ignoredQuery.data
  const availableSenders = data?.availableSenders
  const senderSelectItems = useMemo(
    () => buildSenderSelectItems(availableSenders, filters.sender),
    [availableSenders, filters.sender]
  )

  const promoteIgnoredMutation = useMutation({
    mutationFn: promoteIgnoredEmailApi,
    onSuccess: () => {
      if ((data?.items.length ?? 0) <= 1 && filters.page > 1) {
        setFilters((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))
      }
      invalidateTriageRelatedQueries(queryClient)
    },
  })

  const promoteError = resolvePromoteError(promoteIgnoredMutation)
  const promotingEmailId = promoteIgnoredMutation.isPending
    ? promoteIgnoredMutation.variables
    : undefined

  return (
    <Card>
      <CardHeader>
        <CardTitle>Ignored Emails</CardTitle>
        <CardDescription>
          Inspect emails suppressed by Always ignore rules and run a one-off
          local recovery without changing the sender rule.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <IgnoredEmailsFilters
          search={filters.search}
          senderFilter={filters.sender}
          senderSelectItems={senderSelectItems}
          onSearchChange={(value) => {
            setFilters((prev) => ({ ...prev, search: value, page: 1 }))
          }}
          onSenderChange={(value) => {
            setFilters((prev) => ({
              ...prev,
              sender: value ?? ALL_SENDERS,
              page: 1,
            }))
          }}
        />

        {promoteError && (
          <Alert variant="destructive">
            <AlertDescription>{promoteError}</AlertDescription>
          </Alert>
        )}

        <IgnoredEmailsList
          isPending={ignoredQuery.isPending}
          isError={ignoredQuery.isError}
          error={ignoredQuery.error}
          data={data}
          page={filters.page}
          isFetching={ignoredQuery.isFetching}
          hasActiveFilters={hasActiveFilters}
          timezone={settings?.timezone}
          promotingEmailId={promotingEmailId}
          isPromotePending={promoteIgnoredMutation.isPending}
          onPromote={(emailId) => promoteIgnoredMutation.mutate(emailId)}
          onPreviousPage={() =>
            setFilters((prev) => ({
              ...prev,
              page: Math.max(1, prev.page - 1),
            }))
          }
          onNextPage={() =>
            setFilters((prev) => ({ ...prev, page: prev.page + 1 }))
          }
        />
      </CardContent>
    </Card>
  )
}
