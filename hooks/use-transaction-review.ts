import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react"

import {
  transactionInspectorQuery,
  type TransactionInspectorScope,
} from "@/lib/api/transaction-inspector"
import type { transactionsQuery } from "@/lib/api/transactions"
import { getErrorMessage } from "@/lib/errors"

export type ReviewDirection = "previous" | "next"
export type ReviewTab = "details" | "note"

const DEFAULT_REVIEW_TAB: ReviewTab = "details"

type LedgerParams = NonNullable<Parameters<typeof transactionsQuery>[0]>

type ReviewSession = {
  id: string
  scope: string
  pending: boolean
  initialTab: ReviewTab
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
    { previous_id?: string | null; next_id?: string | null } | null | undefined
) {
  const previousId = neighbors?.previous_id ?? null
  const nextId = neighbors?.next_id ?? null
  if (!session) {
    return {
      sessionId: null,
      previousId,
      nextId,
      pending: false,
      initialTab: DEFAULT_REVIEW_TAB,
      error: undefined,
    }
  }
  return {
    sessionId: session.id,
    previousId,
    nextId,
    pending: session.pending,
    initialTab: session.initialTab,
    error: session.error,
  }
}

function useNeighborScope(params: LedgerParams): TransactionInspectorScope {
  return useMemo<TransactionInspectorScope>(
    () => ({
      month: params.month,
      category: params.category,
      tag: params.tag,
      accountId: params.accountId,
      kind: params.kind,
      sourceType: params.sourceType,
      destinationAccountType: params.destinationAccountType,
      search: params.search,
      sort: params.sort,
      unreviewedOnly: params.unreviewedOnly,
    }),
    [
      params.accountId,
      params.category,
      params.destinationAccountType,
      params.kind,
      params.month,
      params.search,
      params.sort,
      params.sourceType,
      params.tag,
      params.unreviewedOnly,
    ]
  )
}

function handleReviewWriteSuccess(opts: {
  currentId: string
  capturedNextId: string | null
  advance: boolean
  open: (id: string) => void
  queryClient: ReturnType<typeof useQueryClient>
}) {
  if (opts.advance && opts.capturedNextId) {
    opts.open(opts.capturedNextId)
    return
  }
  void opts.queryClient.invalidateQueries({
    queryKey: ["transactions", "inspector", opts.currentId],
  })
}

async function runReviewWrite(opts: {
  currentId: string
  capturedNextId: string | null
  advance: boolean
  runWrite: () => Promise<unknown>
  isCurrent: () => boolean
  open: (id: string) => void
  queryClient: ReturnType<typeof useQueryClient>
  setSession: React.Dispatch<React.SetStateAction<ReviewSession | null>>
  pendingId: React.RefObject<string | null>
}) {
  const { currentId, runWrite, isCurrent, setSession, pendingId } = opts
  pendingId.current = currentId
  setSession(patchReviewSession(currentId, { pending: true, error: undefined }))

  try {
    await runWrite()
    if (isCurrent()) handleReviewWriteSuccess(opts)
  } catch (err) {
    if (isCurrent()) {
      setSession(
        patchReviewSession(currentId, {
          error: getErrorMessage(err, "Failed to save transaction."),
        })
      )
    }
  } finally {
    if (pendingId.current === currentId) {
      pendingId.current = null
      setSession(patchReviewSession(currentId, { pending: false }))
    }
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

  const neighborScope = useNeighborScope(params)
  const neighborsQuery = useQuery({
    ...transactionInspectorQuery(session?.id ?? "", neighborScope),
    enabled: Boolean(session && session.scope === scope),
  })

  const { sessionId, previousId, nextId, pending, initialTab, error } =
    deriveReviewState(session, neighborsQuery.data?.neighbors)

  const open = useCallback(
    (id: string, tab: ReviewTab = DEFAULT_REVIEW_TAB) => {
      openId.current = id
      void queryClient.prefetchQuery(
        transactionInspectorQuery(id, neighborScope)
      )
      setSession({ id, scope, pending: false, initialTab: tab })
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
      if (targetId) open(targetId)
    },
    [nextId, open, previousId, sessionId]
  )

  const write = useCallback(
    async (runWrite: () => Promise<unknown>, advance: boolean) => {
      if (!canStartReviewWrite(sessionId, openId.current, pendingId.current))
        return
      await runReviewWrite({
        currentId: sessionId,
        capturedNextId: nextId,
        advance,
        runWrite,
        isCurrent: () =>
          openId.current === sessionId && activeScope.current === scope,
        open,
        queryClient,
        setSession,
        pendingId,
      })
    },
    [nextId, open, queryClient, scope, sessionId]
  )

  return {
    transactionId: sessionId,
    neighborScope,
    previous: Boolean(previousId),
    next: Boolean(nextId),
    pending,
    initialTab,
    error,
    open,
    close,
    navigate,
    write,
  }
}
