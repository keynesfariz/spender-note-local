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
import {
  invalidateTriageRelatedQueries,
  promoteIgnoredEmailApi,
  triageIgnoredEmailsQuery,
} from "@/lib/api/triage"
import { type SavedSettingsView } from "@/lib/api/types.generated"
import { formatMinorCurrency, formatUtcInTimezone } from "@/lib/format"
import { IgnoredEmailBodyPreview } from "./ignored-email-body"

const ALL_SENDERS = "__all__"
const IGNORED_PAGE_SIZE = 25

type PromoteActionState = {
  promotingEmailId: string | null
  promoteError: string | null
}

const INITIAL_PROMOTE_ACTION_STATE: PromoteActionState = {
  promotingEmailId: null,
  promoteError: null,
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
  const [actionState, setActionState] = useState<PromoteActionState>(
    INITIAL_PROMOTE_ACTION_STATE
  )

  const { sender: senderFilter, search, page } = filters
  const { promotingEmailId, promoteError } = actionState

  const ignoredQuery = useQuery(
    triageIgnoredEmailsQuery({
      senderEmail: senderFilter === ALL_SENDERS ? undefined : senderFilter,
      search: search.trim() || undefined,
      page,
      pageSize: IGNORED_PAGE_SIZE,
    })
  )

  const availableSenders = ignoredQuery.data?.availableSenders
  const senderSelectItems = useMemo(() => {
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
  }, [availableSenders, senderFilter])

  const promoteIgnoredMutation = useMutation({
    mutationFn: promoteIgnoredEmailApi,
    onMutate: (emailId) => {
      setActionState({
        promotingEmailId: emailId,
        promoteError: null,
      })
    },
    onSuccess: () => {
      if ((ignoredQuery.data?.items.length ?? 0) <= 1 && page > 1) {
        setFilters((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))
      }
      invalidateTriageRelatedQueries(queryClient)
    },
    onError: (err) => {
      setActionState((prev) => ({
        ...prev,
        promoteError:
          err instanceof Error
            ? err.message
            : "Failed to promote ignored email.",
      }))
    },
    onSettled: () => {
      setActionState((prev) => ({ ...prev, promotingEmailId: null }))
    },
  })

  const ignoredItems = ignoredQuery.data?.items ?? []
  const ignoredTotalCount = ignoredQuery.data?.totalCount ?? 0
  const ignoredTotalPages = Math.max(
    1,
    Math.ceil(ignoredTotalCount / IGNORED_PAGE_SIZE)
  )
  const clampedPage = Math.min(page, ignoredTotalPages)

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
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_16rem]">
          <DebouncedSearchInput
            label="Search ignored emails"
            placeholder="Search sender, subject, merchant, or cue..."
            value={search}
            onSearch={(value) => {
              setFilters((prev) => ({ ...prev, search: value, page: 1 }))
            }}
          />

          <Select
            items={senderSelectItems}
            value={senderFilter}
            onValueChange={(value) => {
              setFilters((prev) => ({
                ...prev,
                sender: value ?? ALL_SENDERS,
                page: 1,
              }))
            }}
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

        {promoteError && (
          <Alert variant="destructive">
            <AlertDescription>{promoteError}</AlertDescription>
          </Alert>
        )}

        {ignoredQuery.isPending ? (
          <div className="space-y-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : ignoredQuery.isError ? (
          <Alert variant="destructive">
            <AlertDescription>
              {ignoredQuery.error instanceof Error
                ? ignoredQuery.error.message
                : "Failed to load ignored emails."}
            </AlertDescription>
          </Alert>
        ) : ignoredItems.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">
            {senderFilter !== ALL_SENDERS || search.trim()
              ? "No ignored emails match the current filters."
              : "No ignored emails stored right now."}
          </p>
        ) : (
          <div className="space-y-3">
            {ignoredItems.map((item, idx) => {
              const hasDraftAmount =
                item.amount_minor !== null &&
                item.amount_minor > 0 &&
                Boolean(item.currency)
              const isPromotingThis = promotingEmailId === item.email_id

              return (
                <div key={item.email_id}>
                  {idx > 0 && <Separator className="mb-3" />}
                  <div className="space-y-2.5 rounded-lg border bg-muted/25 p-3 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium wrap-break-word text-foreground">
                            {item.subject || "Untitled email"}
                          </span>
                          {hasDraftAmount && item.currency ? (
                            <Badge
                              variant="secondary"
                              className="tabular-nums"
                            >
                              {formatMinorCurrency(
                                item.amount_minor!,
                                item.currency
                              )}
                            </Badge>
                          ) : item.preLlmSkipped ? (
                            <Badge variant="outline">
                              Skipped before extraction
                            </Badge>
                          ) : (
                            <Badge variant="outline">No draft amount</Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {item.sender_email} ·{" "}
                          {formatUtcInTimezone(
                            item.occurred_at_utc ?? item.received_at_utc,
                            settings?.timezone
                          )}
                          {item.merchant_raw ? ` · ${item.merchant_raw}` : ""}
                        </p>
                        <p className="font-mono text-xs wrap-break-word text-muted-foreground">
                          Pattern: {item.triage_subject_pattern || "(any)"}
                          {item.triage_body_cue
                            ? ` · Cue: ${item.triage_body_cue}`
                            : ""}
                        </p>
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={promotingEmailId !== null}
                        onClick={() =>
                          promoteIgnoredMutation.mutate(item.email_id)
                        }
                      >
                        {isPromotingThis ? "Promoting..." : "Promote"}
                      </Button>
                    </div>

                    <IgnoredEmailBodyPreview emailId={item.email_id} />
                  </div>
                </div>
              )
            })}

            {ignoredTotalCount > IGNORED_PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-xs text-muted-foreground">
                <span>
                  Showing {(clampedPage - 1) * IGNORED_PAGE_SIZE + 1}–
                  {Math.min(
                    clampedPage * IGNORED_PAGE_SIZE,
                    ignoredTotalCount
                  )}{" "}
                  of {ignoredTotalCount} ignored{" "}
                  {ignoredTotalCount === 1 ? "email" : "emails"}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={clampedPage <= 1 || ignoredQuery.isFetching}
                    onClick={() =>
                      setFilters((prev) => ({
                        ...prev,
                        page: Math.max(1, prev.page - 1),
                      }))
                    }
                  >
                    Previous page
                  </Button>
                  <span className="tabular-nums">
                    Page {clampedPage} of {ignoredTotalPages}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={
                      clampedPage >= ignoredTotalPages ||
                      ignoredQuery.isFetching
                    }
                    onClick={() =>
                      setFilters((prev) => ({ ...prev, page: prev.page + 1 }))
                    }
                  >
                    Next page
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
