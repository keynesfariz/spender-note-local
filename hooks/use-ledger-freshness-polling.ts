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

function resolveTodayStr(
  ledgerToday: string | undefined,
  displayLedger: boolean,
  timezone: string | null | undefined
): string {
  if (displayLedger && ledgerToday) return ledgerToday
  return getTodayDateString(timezone)
}

function resolveDisplayItems(
  items: TransactionListItem[] | undefined,
  displayLedger: boolean
): TransactionListItem[] {
  return displayLedger && items ? items : EMPTY_TRANSACTIONS
}

function resolveLedgerDisplay(
  data: PaginatedTransactionsResponse | undefined,
  displayLedger: boolean,
  timezone: string | null | undefined
) {
  const ledger = data?.ledger
  return {
    ledger,
    todayStr: resolveTodayStr(ledger?.today, displayLedger, timezone),
    items: resolveDisplayItems(data?.items, displayLedger),
  }
}

function shouldRefetchLedger(
  isSkippedTab: boolean,
  ledgerExpired: boolean,
  localeMismatch: boolean
): boolean {
  return !isSkippedTab && (ledgerExpired || localeMismatch)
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

  const { ledgerExpired, localeMismatch, displayLedger } = getLedgerFreshness({
    isRelativeRange,
    ledger: txQuery.data?.ledger,
    mountedAt,
    timezone,
  })

  const { ledger, todayStr, items } = resolveLedgerDisplay(
    txQuery.data,
    displayLedger,
    timezone
  )

  const refreshLedger = txQuery.refetch
  useEffect(() => {
    if (shouldRefetchLedger(isSkippedTab, ledgerExpired, localeMismatch)) {
      void refreshLedger()
    }
    if (localeMismatch) void onRefreshLocale()
  }, [
    isSkippedTab,
    ledgerExpired,
    localeMismatch,
    refreshLedger,
    onRefreshLocale,
  ])

  return { txQuery, ledger, displayLedger, todayStr, items }
}
