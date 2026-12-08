"use client"

import { useEffect, useEffectEvent, useRef } from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { useToastManager } from "@/components/ui/toast"
import type {
  ApplyTriageVerdictInput,
  TriageVerdictResult,
} from "@/lib/api/types.generated"

const UNDO_TIMEOUT_MS = 12_000

function buildUndoToastOptions({
  isUndoing,
  isVerdictPending,
  undoError,
  onUndo,
}: {
  isUndoing: boolean
  isVerdictPending: boolean
  undoError: string | null
  onUndo: () => void
}) {
  const isBusy = isUndoing || isVerdictPending
  return {
    timeout: isBusy || undoError ? 0 : UNDO_TIMEOUT_MS,
    actionProps: {
      children: isUndoing ? "Undoing..." : "Undo",
      disabled: isBusy,
      onClick: onUndo,
    },
    data: {
      preventDismiss: isUndoing,
      details: undoError ? (
        <Alert variant="destructive">
          <AlertDescription>{undoError}</AlertDescription>
        </Alert>
      ) : undefined,
    },
  }
}

export function TriageUndoToast({
  verdict,
  action,
  isUndoing,
  isVerdictPending,
  undoError,
  onUndo,
  onDismiss,
}: {
  verdict: TriageVerdictResult
  action: ApplyTriageVerdictInput["action"]
  isUndoing: boolean
  isVerdictPending: boolean
  undoError: string | null
  onUndo: () => void
  onDismiss: () => void
}) {
  const { add, close, update } = useToastManager()
  const toastId = useRef<string | null>(null)
  const dismiss = useEffectEvent(onDismiss)

  const count = verdict.affectedCount
  const title =
    action === "promote"
      ? `Added ${count} ${count === 1 ? "transaction" : "transactions"} to ledger · Pattern saved`
      : `Ignored ${count} ${count === 1 ? "email" : "emails"} · Rule saved`
  const description =
    verdict.outOfRangeCount > 0
      ? `${verdict.policy.sender_email} · ${verdict.outOfRangeCount} outside current date range`
      : verdict.policy.sender_email

  useEffect(() => {
    const id = add({
      type: "success",
      title,
      description,
      timeout: UNDO_TIMEOUT_MS,
      onClose: () => {
        if (toastId.current === id) dismiss()
      },
    })
    toastId.current = id
    return () => {
      toastId.current = null
      close(id)
    }
  }, [add, close, description, title])

  const undo = useEffectEvent(onUndo)
  useEffect(() => {
    if (!toastId.current) return
    update(
      toastId.current,
      buildUndoToastOptions({
        isUndoing,
        isVerdictPending,
        undoError,
        onUndo: () => undo(),
      })
    )
  }, [description, isUndoing, isVerdictPending, title, undoError, update])

  return null
}
