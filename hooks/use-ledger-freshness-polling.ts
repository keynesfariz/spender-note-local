"use client"

import { type QueryState, useQuery } from "@tanstack/react-query"
import { useEffect, useState } from "react"

import { transactionsQuery } from "@/lib/api/transactions"
import type {
  PaginatedTransactionsResponse,
  TransactionListItem,
} from "@/lib/api/types.generated"
import { getTodayDateString } from "@/lib/format"
import {
  type buildLedgerParams,
  getLedgerFreshness,
  getRelativeLedgerRefetchInterval,
} from "@/lib/transaction-ledger"

const EMPTY_TRANSACTIONS: TransactionListItem[] = []

function relativeLedgerRefetchInterval({
  state,
}: {
  state: Pick<QueryState<PaginatedTransactionsResponse>, "data" | "status">
}) {
  return getRelativeLedgerRefetchInterval(
    state.data?.ledger?.nextDayUtc,
    state.status
  )
}

type UseLedgerFreshnessPollingOptions = {
  ledgerParams: ReturnType<typeof buildLedgerParams>["ledgerParams"]
  activePage: number
  isSkippedTab: boolean
  isRelativeRange: boolean
  timezone: string | null | undefined
  onRefreshLocale: () => Promise<unknown>
}

export function useLedgerFreshnessPolling({
  ledgerParams,
  activePage,
  isSkippedTab,
  isRelativeRange,
  timezone,
  onRefreshLocale,
}: UseLedgerFreshnessPollingOptions) {
  const [mountedAt] = useState(() => Date.now())

  const txQuery = useQuery({
    ...transactionsQuery({ ...ledgerParams, page: activePage }),
    enabled: !isSkippedTab,
    refetchInterval: isRelativeRange ? relativeLedgerRefetchInterval : false,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: isRelativeRange,
  })

  const ledger = txQuery.data?.ledger
  const { ledgerExpired, localeMismatch, displayLedger } = getLedgerFreshness({
    isRelativeRange,
    ledger,
    mountedAt,
    timezone,
  })

  const todayStr =
    (displayLedger && ledger?.today) || getTodayDateString(timezone)

  const refreshLedger = txQuery.refetch
  useEffect(() => {
    if (!isSkippedTab && (ledgerExpired || localeMismatch)) void refreshLedger()
    if (localeMismatch) void onRefreshLocale()
  }, [
    isSkippedTab,
    ledgerExpired,
    localeMismatch,
    refreshLedger,
    onRefreshLocale,
  ])

  const items = displayLedger
    ? (txQuery.data?.items ?? EMPTY_TRANSACTIONS)
    : EMPTY_TRANSACTIONS

  return {
    txQuery,
    ledger,
    displayLedger,
    todayStr,
    items,
  }
}
