import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react"

import {
  transactionInspectorQuery,
  type TransactionInspectorScope,
} from "@/lib/api/transaction-inspector"
import type { transactionsQuery } from "@/lib/api/transactions"

export type ReviewDirection = "previous" | "next"

type LedgerParams = NonNullable<Parameters<typeof transactionsQuery>[0]>

type ReviewSession = {
  id: string
  scope: string
  pending: boolean
  error?: string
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
    enabled: Boolean(session?.id && session.scope === scope),
  })

  const previousId = neighborsQuery.data?.neighbors?.previous_id ?? null
  const nextId = neighborsQuery.data?.neighbors?.next_id ?? null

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
      if (!session || openId.current !== session.id) return
      const targetId = direction === "previous" ? previousId : nextId
      if (!targetId) return
      open(targetId)
    },
    [nextId, open, previousId, session]
  )

  const write = useCallback(
    async (runWrite: () => Promise<unknown>, advance: boolean) => {
      if (
        !session ||
        openId.current !== session.id ||
        pendingId.current === session.id
      ) {
        return
      }
      const currentId = session.id
      const capturedNextId = nextId
      pendingId.current = currentId
      setSession((prev) =>
        prev?.id === currentId
          ? { ...prev, pending: true, error: undefined }
          : prev
      )

      try {
        await runWrite()
        if (openId.current !== currentId || activeScope.current !== scope) {
          return
        }
        if (advance && capturedNextId) {
          open(capturedNextId)
          return
        }
        void queryClient.invalidateQueries({
          queryKey: ["transactions", "inspector", currentId],
        })
      } catch (err) {
        if (openId.current !== currentId || activeScope.current !== scope) {
          return
        }
        setSession((prev) =>
          prev?.id === currentId
            ? {
                ...prev,
                error:
                  err instanceof Error
                    ? err.message
                    : "Failed to save transaction.",
              }
            : prev
        )
      } finally {
        if (pendingId.current === currentId) {
          pendingId.current = null
          setSession((prev) =>
            prev?.id === currentId ? { ...prev, pending: false } : prev
          )
        }
      }
    },
    [nextId, open, queryClient, scope, session]
  )

  return {
    transactionId: session?.id ?? null,
    neighborScope,
    previous: Boolean(previousId),
    next: Boolean(nextId),
    pending: session?.pending ?? false,
    error: session?.error,
    open,
    close,
    navigate,
    write,
  }
}
