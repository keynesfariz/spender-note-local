"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useEffect, useEffectEvent, useRef, useState } from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button, buttonVariants } from "@/components/ui/button"
import { useToastManager } from "@/components/ui/toast"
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
  const { add, close, update } = useToastManager()
  const notification = useRef<{ runId: string; toastId: string } | null>(null)

  const statusQuery = useQuery({
    ...syncStatusQuery(),
    retry: false,
    refetchIntervalInBackground: false,
    refetchInterval: (q) => (q.state.data?.isRunning ? 1500 : false),
  })

  const isRunning = statusQuery.data?.isRunning ?? false
  const latestRunId = statusQuery.data?.latestRun?.id ?? null
  const run = statusQuery.data?.latestRun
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
      void queryClient.invalidateQueries({ queryKey: ["sync-status"] })
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : "Could not retry extractions."
      )
    },
  })

  const failedCount = statusQuery.data?.failedEmailCount ?? 0
  const pendingCount = statusQuery.data?.pendingEmailCount ?? 0
  const provisionalCount = statusQuery.data?.provisionalAccountCount ?? 0

  const publish = useEffectEvent(() => {
    if (!run || dismissedRunId === run.id) return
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

        {run.status !== "running" && provisionalCount > 0 && (
          <Alert>
            <AlertDescription>
              {provisionalCount} provisional{" "}
              {provisionalCount === 1 ? "account needs" : "accounts need"}{" "}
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

        {run.status !== "running" && (failedCount > 0 || pendingCount > 0) && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">
                {pendingCount} pending, {failedCount} failed
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  disabled={retryMutation.isPending}
                  onClick={() => retryMutation.mutate()}
                >
                  {failedCount > 0 ? "Retry pending & failed" : "Retry pending"}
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

    const running = run.status === "running"
    const title = formatRunStatus(run.status)
    const options = {
      title,
      type: running
        ? "loading"
        : run.status === "failed"
          ? "error"
          : isErrorStatus
            ? "warning"
            : run.status === "completed"
              ? "success"
              : "info",
      description: outcomeSummary,
      timeout: 0,
      actionProps: running
        ? {
            children: cancelMutation.isPending ? "Cancelling..." : "Cancel",
            disabled: cancelMutation.isPending,
            onClick: () => cancelMutation.mutate(),
          }
        : undefined,
      data: {
        preventDismiss: running,
        details: (
          <>
            <div className="space-y-1 border-t pt-2 text-xs text-muted-foreground">
              <p className="flex items-center space-x-2">
                <span>{run.fetched_count} fetched</span>{" "}
                <span aria-hidden="true">→</span>
                <span>{run.cleaned_count} cleaned</span>{" "}
                <span aria-hidden="true">→</span>
                <span>{run.imported_count} imported</span>
              </p>
              {run.llm_model && (
                <p className="font-mono wrap-break-word">{run.llm_model}</p>
              )}
            </div>
            {alertsAndRetry}
          </>
        ),
      },
    }

    const previous = notification.current
    if (previous?.runId === run.id) {
      update(previous.toastId, options)
    } else {
      if (previous) close(previous.toastId)
      const toastId = add({
        ...options,
        onClose: () => setDismissedRunId(run.id),
      })
      notification.current = { runId: run.id, toastId }
    }
  })

  useEffect(() => {
    publish()
  }, [
    run,
    dismissedRunId,
    actionError,
    failedCount,
    pendingCount,
    provisionalCount,
    cancelMutation.isPending,
    retryMutation.isPending,
  ])

  return null
}
