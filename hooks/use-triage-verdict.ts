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

import { getErrorMessage } from "@/lib/errors"

export type ActiveTriageUndo = {
  key: string
  verdict: TriageVerdictResult
  action: ApplyTriageVerdictInput["action"]
}

function buildActiveUndo(
  verdict: TriageVerdictResult,
  action: ApplyTriageVerdictInput["action"]
): ActiveTriageUndo {
  return {
    key: `${action}:${verdict.policy.signature_key}:${verdict.affectedEmailIds.join(",")}:${Date.now()}`,
    verdict,
    action,
  }
}

function formatMutationError(
  isError: boolean,
  error: unknown,
  fallback: string
): string | null {
  return isError ? getErrorMessage(error, fallback) : null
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
      setActiveUndo(buildActiveUndo(verdict, vars.action))
      invalidateTriageRelatedQueries(queryClient)
    },
  })

  const pendingVerdict: Pick<
    ApplyTriageVerdictInput,
    "emailId" | "action"
  > | null = triageVerdictMutation.isPending
    ? (triageVerdictMutation.variables ?? null)
    : null

  return {
    triageError: formatMutationError(
      triageVerdictMutation.isError,
      triageVerdictMutation.error,
      "Failed to update skipped email."
    ),
    undoError: formatMutationError(
      undoVerdictMutation.isError,
      undoVerdictMutation.error,
      "Failed to undo triage action."
    ),
    pendingVerdict,
    activeUndo,
    isVerdictPending: triageVerdictMutation.isPending,
    isUndoing: undoVerdictMutation.isPending,
    clearActiveUndo,
    applyVerdict: triageVerdictMutation.mutate,
    undoVerdict: mutateUndo,
  }
}
