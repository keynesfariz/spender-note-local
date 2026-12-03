"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  Loader2Icon,
  XIcon,
} from "lucide-react"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import {
  cancelSyncApi,
  retryFailedExtractionsApi,
  syncStatusQuery,
} from "@/lib/api/sync"

function formatPhase(phase: string): string {
  switch (phase) {
    case "preflight":
      return "Preparing sync..."
    case "fetching":
      return "Fetching Gmail messages..."
    case "syncing":
      return "Fetching & extracting..."
    case "extracting":
      return "Extracting with local LLM..."
    case "done":
      return "Finished"
    default:
      return phase
  }
}

function formatRunStatus(status: string): string {
  switch (status) {
    case "running":
      return "Syncing in background"
    case "completed":
      return "Sync complete"
    case "partial_error":
      return "Sync completed with errors"
    case "failed":
      return "Sync failed"
    case "cancelled":
      return "Sync cancelled"
    case "interrupted":
      return "Previous sync interrupted"
    default:
      return status
  }
}

export function SyncToast() {
  const queryClient = useQueryClient()
  const [dismissedRunId, setDismissedRunId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const prevRunningRef = useRef(false)
  const prevRunIdRef = useRef<string | null>(null)
  const initializedRef = useRef(false)
  const toastRef = useRef<HTMLDivElement | null>(null)

  const statusQuery = useQuery({
    ...syncStatusQuery(),
    retry: false,
    refetchIntervalInBackground: false,
    refetchInterval: (q) => (q.state.data?.isRunning ? 1500 : false),
  })

  const isRunning = statusQuery.data?.isRunning ?? false
  const latestRunId = statusQuery.data?.latestRun?.id ?? null
  const run = statusQuery.data?.latestRun
  const isToastVisible = Boolean(
    run && (isRunning || dismissedRunId !== run.id)
  )

  useEffect(() => {
    const transitionedToDone = prevRunningRef.current && !isRunning
    const fastCompletedNewRun =
      initializedRef.current &&
      !isRunning &&
      latestRunId !== null &&
      latestRunId !== prevRunIdRef.current

    if (transitionedToDone || fastCompletedNewRun) {
      void queryClient.invalidateQueries({ queryKey: ["spending"] })
      void queryClient.invalidateQueries({ queryKey: ["transactions"] })
      void queryClient.invalidateQueries({ queryKey: ["triage"] })
      void queryClient.invalidateQueries({ queryKey: ["accounts"] })
      void queryClient.invalidateQueries({ queryKey: ["senders"] })
      void queryClient.invalidateQueries({ queryKey: ["gmail-status"] })
    }
    initializedRef.current = true
    prevRunningRef.current = isRunning
    prevRunIdRef.current = latestRunId
  }, [isRunning, latestRunId, queryClient])

  useEffect(() => {
    const rootStyle = document.documentElement.style
    if (!isToastVisible || !toastRef.current) {
      rootStyle.removeProperty("--sync-toast-offset")
      return
    }
    const el = toastRef.current
    const updateOffset = () => {
      const height = Math.ceil(el.getBoundingClientRect().height)
      if (height > 0) {
        rootStyle.setProperty("--sync-toast-offset", `${height + 12}px`)
      }
    }
    updateOffset()
    if (typeof ResizeObserver === "undefined") {
      return () => {
        rootStyle.removeProperty("--sync-toast-offset")
      }
    }
    const observer = new ResizeObserver(updateOffset)
    observer.observe(el)
    return () => {
      observer.disconnect()
      rootStyle.removeProperty("--sync-toast-offset")
    }
  }, [isToastVisible])

  const cancelMutation = useMutation({
    mutationFn: () => cancelSyncApi(),
    onSuccess: () => {
      setActionError(null)
      void queryClient.invalidateQueries({ queryKey: ["sync-status"] })
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : "Could not cancel sync."
      )
    },
  })

  const retryMutation = useMutation({
    mutationFn: () => retryFailedExtractionsApi(),
    onSuccess: () => {
      setActionError(null)
      setDismissedRunId(null)
      void queryClient.invalidateQueries({ queryKey: ["sync-status"] })
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : "Could not retry extractions."
      )
    },
  })

  if (!run || !isToastVisible) {
    return null
  }

  const isErrorStatus =
    run.status === "failed" ||
    run.status === "partial_error" ||
    run.failed_count > 0
  const outcomeSummary =
    run.status === "running"
      ? formatPhase(run.phase)
      : run.imported_count === 0 &&
          run.skipped_count === 0 &&
          run.failed_count === 0
        ? "Up to date · no new emails"
        : [
            run.imported_count > 0 ? `${run.imported_count} imported` : null,
            run.skipped_count > 0 ? `${run.skipped_count} skipped` : null,
            run.failed_count > 0 ? `${run.failed_count} failed` : null,
          ]
            .filter(Boolean)
            .join(" · ")

  const alertsAndRetry = (
    <>
      {(actionError ?? run.error_message) && (
        <Alert variant="destructive">
          <AlertDescription>
            {actionError ?? run.error_message}
          </AlertDescription>
        </Alert>
      )}

      {run.status !== "running" &&
        (statusQuery.data?.provisionalAccountCount ?? 0) > 0 && (
          <Alert>
            <AlertDescription>
              {statusQuery.data?.provisionalAccountCount} provisional{" "}
              {statusQuery.data?.provisionalAccountCount === 1
                ? "account needs"
                : "accounts need"}{" "}
              review.{" "}
              <Link href="/accounts" className="underline">
                Review accounts
              </Link>
            </AlertDescription>
          </Alert>
        )}

      {run.status !== "running" && run.has_more_emails === 1 && (
        <Alert>
          <AlertDescription>
            Batch limit reached — more emails are available. Run Sync again to
            fetch the next batch.
          </AlertDescription>
        </Alert>
      )}

      {run.status !== "running" &&
        ((statusQuery.data?.failedEmailCount ?? 0) > 0 ||
          (statusQuery.data?.pendingEmailCount ?? 0) > 0) && (
          <>
            <Separator />
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">
                {statusQuery.data?.pendingEmailCount ?? 0} pending,{" "}
                {statusQuery.data?.failedEmailCount ?? 0} failed
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  disabled={retryMutation.isPending}
                  onClick={() => retryMutation.mutate()}
                >
                  {(statusQuery.data?.failedEmailCount ?? 0) > 0
                    ? "Retry pending & failed"
                    : "Retry pending"}
                </Button>
                <Link
                  href="/settings"
                  className={buttonVariants({
                    variant: "link",
                    size: "sm",
                  })}
                >
                  Settings
                </Link>
              </div>
            </div>
          </>
        )}
    </>
  )

  return (
    <div
      ref={toastRef}
      className="fixed right-5 bottom-5 z-50 w-96 max-w-[calc(100vw-2.5rem)]"
    >
      <Card
        size="sm"
        className="bg-foreground text-background ring-1 ring-background/15"
      >
        <CardContent className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
                {run.status === "running" ? (
                  <Loader2Icon className="size-4 animate-spin" />
                ) : isErrorStatus ? (
                  <AlertCircleIcon className="size-4" />
                ) : (
                  <CheckCircle2Icon className="size-4" />
                )}
              </span>
              <div className="min-w-0 space-y-0.5 leading-tight">
                <p className="font-heading text-sm font-semibold text-background">
                  {formatRunStatus(run.status)}
                </p>
                <p className="text-xs text-background/75">{outcomeSummary}</p>
              </div>
            </div>
            {run.status === "running" ? (
              <Button
                variant="secondary"
                size="xs"
                disabled={cancelMutation.isPending}
                onClick={() => cancelMutation.mutate()}
              >
                {cancelMutation.isPending ? "Cancelling..." : "Cancel"}
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Dismiss sync notification"
                className="text-background/75 hover:bg-background/15 hover:text-background"
                onClick={() => setDismissedRunId(run.id)}
              >
                <XIcon className="size-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>

          <div className="space-y-1.5 border-t border-background/15 pt-2.5 text-xs text-background/75">
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 tabular-nums">
              <span>
                <strong className="font-mono font-semibold text-background">
                  {run.fetched_count}
                </strong>{" "}
                fetched
              </span>
              <span aria-hidden="true">→</span>
              <span>
                <strong className="font-mono font-semibold text-background">
                  {run.cleaned_count}
                </strong>{" "}
                cleaned
              </span>
              <span aria-hidden="true">→</span>
              <span>
                <strong className="font-mono font-semibold text-background">
                  {run.imported_count}
                </strong>{" "}
                imported
              </span>
              {run.skipped_count > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    <strong className="font-mono font-semibold text-background">
                      {run.skipped_count}
                    </strong>{" "}
                    skipped
                  </span>
                </>
              )}
              {run.failed_count > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    <strong className="font-mono font-semibold text-background">
                      {run.failed_count}
                    </strong>{" "}
                    failed
                  </span>
                </>
              )}
            </p>
            {run.llm_model && (
              <p className="truncate font-mono text-xs text-background/60">
                {run.llm_model}
              </p>
            )}
          </div>

          {alertsAndRetry}
        </CardContent>
      </Card>
    </div>
  )
}
