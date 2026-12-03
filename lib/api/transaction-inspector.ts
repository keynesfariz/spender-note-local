import { queryOptions } from "@tanstack/react-query"
import { apiFetch } from "./client"
import {
  appendTransactionFilterParams,
  type TransactionFilterParams,
} from "./transactions"
import type {
  TransactionInspectorView,
  TransactionSourceBody,
} from "./types.generated"

export type TransactionInspectorScope = TransactionFilterParams

function buildInspectorUrl(id: string, scope?: TransactionInspectorScope) {
  const base = `/api/transactions/${encodeURIComponent(id)}`
  if (!scope) return base
  const params = new URLSearchParams({ includeNeighbors: "1" })
  appendTransactionFilterParams(params, scope)
  return `${base}?${params.toString()}`
}

export const transactionInspectorQuery = (
  id: string,
  scope?: TransactionInspectorScope
) =>
  queryOptions({
    queryKey: scope
      ? (["transactions", "inspector", id, scope] as const)
      : (["transactions", "inspector", id] as const),
    // Match the drawer’s client retry behavior when prefetch starts the request.
    retry: 3,
    queryFn: ({ signal }) =>
      apiFetch<TransactionInspectorView>(buildInspectorUrl(id, scope), {
        signal,
      }),
  })

export const transactionSourceBodyQuery = (
  transactionId: string,
  emailId: string
) =>
  queryOptions({
    queryKey: ["transactions", "source-body", transactionId, emailId] as const,
    queryFn: ({ signal }) =>
      apiFetch<TransactionSourceBody>(
        `/api/transactions/${encodeURIComponent(transactionId)}?sourceEmailId=${encodeURIComponent(emailId)}`,
        { signal }
      ),
  })
