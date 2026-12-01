"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useCallback, useState } from "react"

import {
  applyTriageVerdictApi,
  invalidateTriageRelatedQueries,
  undoTriageVerdictApi,
} from "@/lib/api/triage"
import type {
  ApplyTriageVerdictInput,
  TriageVerdictResult,
} from "@/lib/api/types.generated"

export type ActiveTriageUndo = {
  key: string
  verdict: TriageVerdictResult
  action: ApplyTriageVerdictInput["action"]
}

export function useTriageVerdict() {
  const queryClient = useQueryClient()
  const [activeUndo, setActiveUndo] = useState<ActiveTriageUndo | null>(null)

  const undoVerdictMutation = useMutation({
    mutationFn: undoTriageVerdictApi,
    onSuccess: () => {
      setActiveUndo(null)
      invalidateTriageRelatedQueries(queryClient)
    },
    onError: () => {
      invalidateTriageRelatedQueries(queryClient)
    },
  })

  const { reset: resetUndoError, mutate: mutateUndo } = undoVerdictMutation

  const clearActiveUndo = useCallback(() => {
    setActiveUndo(null)
    resetUndoError()
  }, [resetUndoError])

  const triageVerdictMutation = useMutation({
    mutationFn: applyTriageVerdictApi,
    onMutate: () => {
      resetUndoError()
    },
    onSuccess: (verdict, vars) => {
      setActiveUndo({
        key: `${vars.action}:${verdict.policy.signature_key}:${verdict.affectedEmailIds.join(",")}:${Date.now()}`,
        verdict,
        action: vars.action,
      })
      invalidateTriageRelatedQueries(queryClient)
    },
  })

  const { mutate: mutateVerdict } = triageVerdictMutation

  const triageError = triageVerdictMutation.isError
    ? triageVerdictMutation.error instanceof Error
      ? triageVerdictMutation.error.message
      : "Failed to update skipped email."
    : null

  const undoError = undoVerdictMutation.isError
    ? undoVerdictMutation.error instanceof Error
      ? undoVerdictMutation.error.message
      : "Failed to undo triage action."
    : null

  const pendingVerdict: Pick<
    ApplyTriageVerdictInput,
    "emailId" | "action"
  > | null = triageVerdictMutation.isPending
    ? (triageVerdictMutation.variables ?? null)
    : null

  return {
    triageError,
    undoError,
    pendingVerdict,
    activeUndo,
    isVerdictPending: triageVerdictMutation.isPending,
    isUndoing: undoVerdictMutation.isPending,
    clearActiveUndo,
    applyVerdict: mutateVerdict,
    undoVerdict: mutateUndo,
  }
}
