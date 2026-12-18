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
import type { SyncStatusView } from "@/lib/api/types.generated"
import { getErrorMessage } from "@/lib/errors"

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

const RUN_STATUS_LABELS: Record<string, string> = {
  running: "Syncing in background",
  completed: "Sync complete",
  partial_error: "Sync completed with errors",
  failed: "Sync failed",
  cancelled: "Sync cancelled",
  interrupted: "Previous sync interrupted",
}

function formatRunStatus(status: string): string {
  return RUN_STATUS_LABELS[status] ?? status
}

type SyncRun = NonNullable<SyncStatusView["latestRun"]>

function formatOutcomeSummary(run: SyncRun): string {
  if (run.status === "running") return formatPhase(run.phase)

  const parts = [
    run.imported_count > 0 ? `${run.imported_count} imported` : null,
    run.skipped_count > 0 ? `${run.skipped_count} skipped` : null,
    run.failed_count > 0 ? `${run.failed_count} failed` : null,
  ].filter(Boolean)

  return parts.length > 0 ? parts.join(" · ") : "Up to date · no new emails"
}

function getToastType(
  run: SyncRun
): "loading" | "error" | "warning" | "success" | "info" {
  if (run.status === "running") return "loading"
  if (run.status === "failed") return "error"
  if (run.status === "partial_error" || run.failed_count > 0) return "warning"
  if (run.status === "completed") return "success"
  return "info"
}

const SYNC_INVALIDATION_KEYS = [
  "spending",
  "transactions",
  "triage",
  "accounts",
  "senders",
  "gmail-status",
] as const

function SyncRetryRow({
  failedCount,
  pendingCount,
  isRetrying,
  onRetry,
}: {
  failedCount: number
  pendingCount: number
  isRetrying: boolean
  onRetry: () => void
}) {
  if (failedCount <= 0 && pendingCount <= 0) return null

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <span className="text-muted-foreground">
        {pendingCount} pending, {failedCount} failed
      </span>
      <div className="flex items-center gap-2">
        <Button size="sm" disabled={isRetrying} onClick={onRetry}>
          {failedCount > 0 ? "Retry pending & failed" : "Retry pending"}
        </Button>
        <Link
          href="/settings"
          className={buttonVariants({ variant: "link", size: "sm" })}
        >
          Settings
        </Link>
      </div>
    </div>
  )
}

function SyncToastPostRunAlerts({
  run,
  failedCount,
  pendingCount,
  provisionalCount,
  isRetrying,
  onRetry,
}: {
  run: SyncRun
  failedCount: number
  pendingCount: number
  provisionalCount: number
  isRetrying: boolean
  onRetry: () => void
}) {
  if (run.status === "running") return null

  return (
    <>
      {provisionalCount > 0 && (
        <Alert>
          <AlertDescription>
            {provisionalCount} provisional{" "}
            {provisionalCount === 1 ? "account needs" : "accounts need"} review.{" "}
            <Link href="/accounts" className="underline">
              Review accounts
            </Link>
          </AlertDescription>
        </Alert>
      )}

      {run.has_more_emails === 1 && (
        <Alert>
          <AlertDescription>
            Batch limit reached — more emails are available. Run Sync again to
            fetch the next batch.
          </AlertDescription>
        </Alert>
      )}

      <SyncRetryRow
        failedCount={failedCount}
        pendingCount={pendingCount}
        isRetrying={isRetrying}
        onRetry={onRetry}
      />
    </>
  )
}

function SyncToastDetails({
  run,
  actionError,
  failedCount,
  pendingCount,
  provisionalCount,
  isRetrying,
  onRetry,
}: {
  run: SyncRun
  actionError: string | null
  failedCount: number
  pendingCount: number
  provisionalCount: number
  isRetrying: boolean
  onRetry: () => void
}) {
  const errorMessage = actionError ?? run.error_message

  return (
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

      {errorMessage && (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      <SyncToastPostRunAlerts
        run={run}
        failedCount={failedCount}
        pendingCount={pendingCount}
        provisionalCount={provisionalCount}
        isRetrying={isRetrying}
        onRetry={onRetry}
      />
    </>
  )
}

function isFastCompletedRun(
  initialized: boolean,
  isRunning: boolean,
  latestRunId: string | null,
  prevRunId: string | null
) {
  return (
    initialized &&
    !isRunning &&
    latestRunId !== null &&
    latestRunId !== prevRunId
  )
}

function useSyncCompletionInvalidation(
  isRunning: boolean,
  latestRunId: string | null
) {
  const queryClient = useQueryClient()
  const prevRunningRef = useRef(false)
  const prevRunIdRef = useRef<string | null>(null)
  const initializedRef = useRef(false)

  useEffect(() => {
    const transitionedToDone = prevRunningRef.current && !isRunning
    const fastCompletedNewRun = isFastCompletedRun(
      initializedRef.current,
      isRunning,
      latestRunId,
      prevRunIdRef.current
    )

    if (transitionedToDone || fastCompletedNewRun) {
      for (const key of SYNC_INVALIDATION_KEYS) {
        void queryClient.invalidateQueries({ queryKey: [key] })
      }
    }
    initializedRef.current = true
    prevRunningRef.current = isRunning
    prevRunIdRef.current = latestRunId
  }, [isRunning, latestRunId, queryClient])
}

function useSyncActionMutation(
  mutationFn: () => Promise<unknown>,
  fallbackError: string,
  setActionError: (message: string | null) => void
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () => {
      setActionError(null)
      void queryClient.invalidateQueries({ queryKey: ["sync-status"] })
    },
    onError: (err) => {
      setActionError(getErrorMessage(err, fallbackError))
    },
  })
}

function getSyncCounts(data: SyncStatusView | undefined) {
  if (!data) {
    return { failedCount: 0, pendingCount: 0, provisionalCount: 0 }
  }
  return {
    failedCount: data.failedEmailCount ?? 0,
    pendingCount: data.pendingEmailCount ?? 0,
    provisionalCount: data.provisionalAccountCount ?? 0,
  }
}

function buildSyncToastOptions({
  run,
  actionError,
  failedCount,
  pendingCount,
  provisionalCount,
  isCancelling,
  isRetrying,
  onCancel,
  onRetry,
}: {
  run: SyncRun
  actionError: string | null
  failedCount: number
  pendingCount: number
  provisionalCount: number
  isCancelling: boolean
  isRetrying: boolean
  onCancel: () => void
  onRetry: () => void
}) {
  const running = run.status === "running"
  return {
    title: formatRunStatus(run.status),
    type: getToastType(run),
    description: formatOutcomeSummary(run),
    timeout: 0,
    actionProps: running
      ? {
          children: isCancelling ? "Cancelling..." : "Cancel",
          disabled: isCancelling,
          onClick: onCancel,
        }
      : undefined,
    data: {
      preventDismiss: running,
      details: (
        <SyncToastDetails
          run={run}
          actionError={actionError}
          failedCount={failedCount}
          pendingCount={pendingCount}
          provisionalCount={provisionalCount}
          isRetrying={isRetrying}
          onRetry={onRetry}
        />
      ),
    },
  }
}

export function SyncToast() {
  const [dismissedRunId, setDismissedRunId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const { add, close, update } = useToastManager()
  const notification = useRef<{ runId: string; toastId: string } | null>(null)

  const statusQuery = useQuery({
    ...syncStatusQuery(),
    retry: false,
    refetchIntervalInBackground: false,
    refetchInterval: (q) => (q.state.data?.isRunning ? 1500 : false),
  })

  const data = statusQuery.data
  const run = data?.latestRun
  useSyncCompletionInvalidation(Boolean(data?.isRunning), run?.id ?? null)

  const cancelMutation = useSyncActionMutation(
    cancelSyncApi,
    "Could not cancel sync.",
    setActionError
  )
  const retryMutation = useSyncActionMutation(
    retryFailedExtractionsApi,
    "Could not retry extractions.",
    setActionError
  )

  const { failedCount, pendingCount, provisionalCount } = getSyncCounts(data)

  const publish = useEffectEvent(() => {
    if (!run || dismissedRunId === run.id) return

    const options = buildSyncToastOptions({
      run,
      actionError,
      failedCount,
      pendingCount,
      provisionalCount,
      isCancelling: cancelMutation.isPending,
      isRetrying: retryMutation.isPending,
      onCancel: () => cancelMutation.mutate(),
      onRetry: () => retryMutation.mutate(),
    })

    const previous = notification.current
    if (previous?.runId === run.id) {
      update(previous.toastId, options)
      return
    }
    if (previous) close(previous.toastId)
    const toastId = add({
      ...options,
      onClose: () => setDismissedRunId(run.id),
    })
    notification.current = { runId: run.id, toastId }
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
