import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react"

import { transactionInspectorQuery } from "@/lib/api/transaction-inspector"
import { transactionsQuery } from "@/lib/api/transactions"
import type { PaginatedTransactionsResponse } from "@/lib/api/types.generated"
import {
  executeReviewAction,
  getReviewPosition,
  locateTransactionInLedger,
  resolveEffectiveReviewPosition,
  type ReviewActionInput,
  type ReviewDirection,
  type ReviewPosition,
} from "@/lib/transaction-review"

type LedgerParams = NonNullable<Parameters<typeof transactionsQuery>[0]>

type Selection = {
  id: string
  scope: string
  position: ReviewPosition | null
  dayBoundary: string | undefined
}

type ReviewSession = {
  selection: Selection
  pending: boolean
  error?: string
  savedPosition?: ReviewPosition
  resolvedPosition?: ReviewPosition
}

export function useTransactionReview({
  params,
  page,
  scope,
  isRelativeRange,
  onPageChange,
}: {
  params: LedgerParams
  page: PaginatedTransactionsResponse | undefined
  scope: string
  isRelativeRange: boolean
  onPageChange: (page: number) => void
}) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<ReviewSession | null>(null)
  const selection = session?.selection ?? null
  const openSelection = useRef<Selection | null>(null)
  const pendingSelection = useRef<Selection | null>(null)
  const activeScope = useRef(scope)

  useLayoutEffect(() => {
    activeScope.current = scope
    return () => {
      activeScope.current = ""
    }
  }, [scope])

  const isDateFiltered = params.ledgerRange !== "all"
  const reviewParams = useMemo<LedgerParams>(
    () =>
      isDateFiltered
        ? {
            ...params,
            ledgerRange: "all",
            startDate: undefined,
            endDate: undefined,
          }
        : params,
    [isDateFiltered, params]
  )

  const select = useCallback((next: Selection | null) => {
    openSelection.current = next
    setSession(next ? { selection: next, pending: false } : null)
  }, [])

  const open = useCallback(
    (id: string) => {
      void queryClient.prefetchQuery(transactionInspectorQuery(id))
      const nextSelection: Selection = {
        id,
        scope,
        position: !isDateFiltered && page ? getReviewPosition(page, id) : null,
        dayBoundary: page?.ledger?.nextDayUtc,
      }
      select(nextSelection)

      if (!isDateFiltered) return

      const targetRow = page?.items.find((row) => row.id === id)
      void locateTransactionInLedger(
        id,
        targetRow,
        (pageNumber) =>
          queryClient.fetchQuery(
            transactionsQuery({ ...reviewParams, page: pageNumber })
          ),
        () => openSelection.current !== nextSelection
      ).then((found) => {
        if (!found) return
        setSession((previous) =>
          previous?.selection === nextSelection
            ? { ...previous, resolvedPosition: found }
            : previous
        )
      })
    },
    [isDateFiltered, page, queryClient, reviewParams, scope, select]
  )

  const heldPosition = session?.savedPosition ?? null
  const livePosition =
    !isDateFiltered && page && selection
      ? getReviewPosition(page, selection.id)
      : null
  const position = resolveEffectiveReviewPosition({
    scopeMatches: selection?.scope === scope,
    heldPosition,
    livePosition,
    resolvedPosition: session?.resolvedPosition ?? null,
    initialPosition: selection?.position ?? null,
  })

  async function run(action: ReviewActionInput) {
    if (
      !selection ||
      openSelection.current !== selection ||
      pendingSelection.current === selection
    ) {
      return
    }
    const current = selection
    const isCurrent = () =>
      openSelection.current === current && activeScope.current === scope

    function updateSession(changes: Partial<Omit<ReviewSession, "selection">>) {
      setSession((previous) =>
        previous?.selection === current ? { ...previous, ...changes } : previous
      )
    }

    pendingSelection.current = current
    updateSession({ pending: true, error: undefined })

    const loadPage = async (pageNumber: number) => {
      const result = await queryClient.fetchQuery({
        ...transactionsQuery({ ...reviewParams, page: pageNumber }),
        staleTime: 0,
      })
      if (
        !isDateFiltered &&
        isRelativeRange &&
        current.dayBoundary &&
        result.ledger?.nextDayUtc !== current.dayBoundary
      ) {
        throw new Error(
          "The date range changed. Reopen the transaction from the list."
        )
      }
      return result
    }

    function move(destination: ReviewPosition) {
      if (!isCurrent()) return
      if (!isDateFiltered && page?.page !== destination.page) {
        onPageChange(destination.page)
      }
      select({
        id: destination.row.id,
        scope,
        position: destination,
        dayBoundary: current.dayBoundary,
      })
    }

    try {
      const result = await executeReviewAction({
        action,
        position,
        heldPosition,
        livePosition,
        currentPage: page,
        loadPage,
        isCurrent,
      })
      if (!isCurrent()) return
      switch (result.kind) {
        case "noop":
          return
        case "move":
          move(result.destination)
          return
        case "saved":
          updateSession({ savedPosition: result.savedPosition })
          return
        case "saved_and_move":
          updateSession({ savedPosition: result.savedPosition })
          move(result.destination)
          return
        case "saved_with_error":
          updateSession({
            savedPosition: result.savedPosition,
            error: result.error,
          })
          return
        case "error":
          updateSession({ error: result.error })
          return
      }
    } finally {
      if (pendingSelection.current === current) {
        pendingSelection.current = null
        updateSession({ pending: false })
      }
    }
  }

  return {
    transactionId: selection?.id ?? null,
    previous: Boolean(position?.previous),
    next: Boolean(position?.next),
    pending: session?.pending ?? false,
    error: session?.error,
    open,
    close: () => {
      if (selection) select(null)
    },
    navigate: (direction: ReviewDirection) => run({ direction }),
    write: (write: () => Promise<unknown>, advance: boolean) =>
      run({ write, direction: advance ? "next" : undefined }),
  }
}
