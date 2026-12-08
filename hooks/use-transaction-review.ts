import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react"

import {
  transactionInspectorQuery,
  type TransactionInspectorScope,
} from "@/lib/api/transaction-inspector"
import type { transactionsQuery } from "@/lib/api/transactions"
import { getErrorMessage } from "@/lib/errors"

export type ReviewDirection = "previous" | "next"

type LedgerParams = NonNullable<Parameters<typeof transactionsQuery>[0]>

type ReviewSession = {
  id: string
  scope: string
  pending: boolean
  error?: string
}

function patchReviewSession(
  id: string,
  patch: Partial<ReviewSession>
): (prev: ReviewSession | null) => ReviewSession | null {
  return (prev) => (prev?.id === id ? { ...prev, ...patch } : prev)
}

function canStartReviewWrite(
  currentId: string | null,
  openId: string | null,
  pendingId: string | null
): currentId is string {
  return Boolean(currentId && openId === currentId && pendingId !== currentId)
}

function deriveReviewState(
  session: ReviewSession | null,
  neighbors:
    | { previous_id?: string | null; next_id?: string | null }
    | null
    | undefined
) {
  const previousId = neighbors?.previous_id ?? null
  const nextId = neighbors?.next_id ?? null
  if (!session) {
    return {
      sessionId: null,
      previousId,
      nextId,
      pending: false,
      error: undefined,
    }
  }
  return {
    sessionId: session.id,
    previousId,
    nextId,
    pending: session.pending,
    error: session.error,
  }
}

export function useTransactionReview({
  params,
  scope,
}: {
  params: LedgerParams
  scope: string
}) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<ReviewSession | null>(null)
  const openId = useRef<string | null>(null)
  const pendingId = useRef<string | null>(null)
  const activeScope = useRef(scope)

  useLayoutEffect(() => {
    activeScope.current = scope
    return () => {
      activeScope.current = ""
    }
  }, [scope])

  const neighborScope = useMemo<TransactionInspectorScope>(
    () => ({
      month: params.month,
      category: params.category,
      tag: params.tag,
      accountId: params.accountId,
      kind: params.kind,
      sourceType: params.sourceType,
      destinationAccountType: params.destinationAccountType,
      search: params.search,
      unreviewedOnly: params.unreviewedOnly,
    }),
    [
      params.accountId,
      params.category,
      params.destinationAccountType,
      params.kind,
      params.month,
      params.search,
      params.sourceType,
      params.tag,
      params.unreviewedOnly,
    ]
  )

  const neighborsQuery = useQuery({
    ...transactionInspectorQuery(session?.id ?? "", neighborScope),
    enabled: Boolean(session && session.scope === scope),
  })

  const { sessionId, previousId, nextId, pending, error } = deriveReviewState(
    session,
    neighborsQuery.data?.neighbors
  )

  const open = useCallback(
    (id: string) => {
      openId.current = id
      void queryClient.prefetchQuery(
        transactionInspectorQuery(id, neighborScope)
      )
      setSession({ id, scope, pending: false })
    },
    [neighborScope, queryClient, scope]
  )

  const close = useCallback(() => {
    openId.current = null
    setSession(null)
  }, [])

  const navigate = useCallback(
    async (direction: ReviewDirection) => {
      if (!sessionId || openId.current !== sessionId) return
      const targetId = direction === "previous" ? previousId : nextId
      if (!targetId) return
      open(targetId)
    },
    [nextId, open, previousId, sessionId]
  )

  const write = useCallback(
    async (runWrite: () => Promise<unknown>, advance: boolean) => {
      if (!canStartReviewWrite(sessionId, openId.current, pendingId.current)) {
        return
      }
      const currentId = sessionId
      const capturedNextId = nextId
      const isCurrent = () =>
        openId.current === currentId && activeScope.current === scope

      pendingId.current = currentId
      setSession(patchReviewSession(currentId, { pending: true, error: undefined }))

      try {
        await runWrite()
        if (!isCurrent()) return
        if (advance && capturedNextId) {
          open(capturedNextId)
          return
        }
        void queryClient.invalidateQueries({
          queryKey: ["transactions", "inspector", currentId],
        })
      } catch (err) {
        if (!isCurrent()) return
        setSession(
          patchReviewSession(currentId, {
            error: getErrorMessage(err, "Failed to save transaction."),
          })
        )
      } finally {
        if (pendingId.current === currentId) {
          pendingId.current = null
          setSession(patchReviewSession(currentId, { pending: false }))
        }
      }
    },
    [nextId, open, queryClient, scope, sessionId]
  )

  return {
    transactionId: sessionId,
    neighborScope,
    previous: Boolean(previousId),
    next: Boolean(nextId),
    pending,
    error,
    open,
    close,
    navigate,
    write,
  }
}
