import { queryOptions, type QueryClient } from "@tanstack/react-query"
import { apiFetch } from "./client"
import type {
  BulkUpdateTransactionsResult,
  MonthlySpendingSummary,
  PaginatedTransactionsResponse,
  TransactionEnrichmentPreview,
  MergeTransactionResult,
  TransactionListItem,
} from "./types.generated"

export const monthlySummaryQuery = (
  month?: string,
  { category, tag }: { category?: string; tag?: string } = {}
) =>
  queryOptions({
    queryKey: [
      "spending",
      "summary",
      month ?? "current",
      category,
      tag,
    ] as const,
    queryFn: ({ signal }) => {
      const params = new URLSearchParams()
      if (month) params.set("month", month)
      if (category) params.set("category", category)
      if (tag) params.set("tag", tag)
      const qs = params.toString()
      return apiFetch<MonthlySpendingSummary>(
        `/api/spending/summary${qs ? `?${qs}` : ""}`,
        { signal }
      )
    },
  })

export const TRANSACTIONS_PAGE_SIZE = 25

export const TRANSACTION_KIND_VALUES = [
  "expense",
  "income",
  "transfer",
] as const
export type TransactionKind = (typeof TRANSACTION_KIND_VALUES)[number]

export const TRANSACTION_SORT_VALUES = [
  "newest",
  "oldest",
  "amount_desc",
  "amount_asc",
] as const
export type TransactionSort = (typeof TRANSACTION_SORT_VALUES)[number]

export function isTransactionKind(value: string): value is TransactionKind {
  return (TRANSACTION_KIND_VALUES as readonly string[]).includes(value)
}

export const DEFAULT_LEDGER_PARAMS = {
  ledgerRange: "dates",
  page: 1,
  pageSize: TRANSACTIONS_PAGE_SIZE,
} as const

export type TransactionFilterParams = {
  month?: string
  category?: string
  tag?: string
  accountId?: string
  kind?: TransactionKind
  destinationAccountType?: "credit_card"
  sourceType?: TransactionListItem["source_type"]
  search?: string
  sort?: TransactionSort
  unreviewedOnly?: boolean
  untaggedOnly?: boolean
  uncategorizedOnly?: boolean
  minAmountMinor?: number
  maxAmountMinor?: number
}

const STRING_FILTER_KEYS: readonly [
  keyof Omit<
    TransactionFilterParams,
    | "unreviewedOnly"
    | "untaggedOnly"
    | "uncategorizedOnly"
    | "minAmountMinor"
    | "maxAmountMinor"
  >,
  string,
][] = [
  ["month", "month"],
  ["category", "category"],
  ["tag", "tag"],
  ["accountId", "accountId"],
  ["kind", "kind"],
  ["destinationAccountType", "destination_account_type"],
  ["sourceType", "sourceType"],
  ["search", "search"],
  ["sort", "sort"],
]

export function appendTransactionFilterParams(
  sp: URLSearchParams,
  params?: TransactionFilterParams
) {
  if (!params) return
  for (const [key, queryKey] of STRING_FILTER_KEYS) {
    const value = params[key]
    if (value) sp.set(queryKey, value)
  }
  if (params.unreviewedOnly) sp.set("unreviewedOnly", "true")
  if (params.untaggedOnly) sp.set("untagged", "true")
  if (params.uncategorizedOnly) sp.set("uncategorized", "true")
  if (params.minAmountMinor !== undefined)
    sp.set("minAmount", String(params.minAmountMinor))
  if (params.maxAmountMinor !== undefined)
    sp.set("maxAmount", String(params.maxAmountMinor))
}

type TransactionListQueryParams = TransactionFilterParams & {
  ledgerRange?: "all" | "dates"
  startDate?: string
  endDate?: string
  page?: number
  pageSize?: number
}

const LEDGER_PREFIX_KEYS = ["ledgerRange", "startDate", "endDate"] as const
const LEDGER_SUFFIX_KEYS = ["page", "pageSize"] as const

export function buildTransactionsSearchParams(
  params?: TransactionListQueryParams
): URLSearchParams {
  const sp = new URLSearchParams()
  if (!params) return sp
  for (const key of LEDGER_PREFIX_KEYS) {
    const value = params[key]
    if (value) sp.set(key, value)
  }
  appendTransactionFilterParams(sp, params)
  for (const key of LEDGER_SUFFIX_KEYS) {
    const value = params[key]
    if (value) sp.set(key, String(value))
  }
  return sp
}

export const transactionsQuery = (params?: TransactionListQueryParams) =>
  queryOptions({
    queryKey: ["transactions", "list", params ?? {}] as const,
    queryFn: ({ signal }) => {
      const qs = buildTransactionsSearchParams(params).toString()
      return apiFetch<PaginatedTransactionsResponse>(
        `/api/transactions${qs ? `?${qs}` : ""}`,
        { signal }
      )
    },
  })

export const addManualTransactionApi = (input: {
  kind?: "expense" | "income"
  amount_minor: number
  occurred_at_utc: string
  remark: string
  category?: string
  tag_ids?: string[]
  account_id?: string | null
  note?: string | null
}) =>
  apiFetch<TransactionListItem>("/api/transactions", {
    method: "POST",
    body: JSON.stringify(input),
  })

type TransferAction = "record" | "match" | "non_transaction"

export type TransferMutationItem = {
  action?: TransferAction
  id?: string
  request_id?: string
  account_id?: string
  destination_account_id?: string
  amount_minor?: number
  destination_amount_minor?: number
  occurred_at_utc?: string
  source_posted_at_utc?: string | null
  destination_posted_at_utc?: string | null
  note?: string | null
  email_ids?: string[]
  expected_transaction_id?: string
  match_transaction_id?: string
  card_payment?: boolean
}

export const saveTransfersApi = (items: TransferMutationItem[]) =>
  apiFetch<{ items: TransactionListItem[] }>("/api/transactions/transfers", {
    method: "POST",
    body: JSON.stringify({ action: "record", items }),
  })

export const updateTransactionApi = (input: {
  id: string
  amount_minor?: number
  occurred_at_utc?: string
  remark?: string
  remark_user_edited?: boolean
  category?: string
  tag_ids?: string[]
  tag_names?: string[]
  account_id?: string | null
  note?: string | null
  convertToLocalCurrency?: boolean
}) => {
  const { id, ...patch } = input
  return apiFetch<TransactionListItem>(
    `/api/transactions/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(patch),
    }
  )
}

export const deleteTransactionApi = (id: string) =>
  apiFetch(`/api/transactions/${encodeURIComponent(id)}`, { method: "DELETE" })

export const deleteTransactionsApi = (transactionIds: string[]) =>
  apiFetch<{ deletedCount: number }>("/api/transactions/delete", {
    method: "POST",
    body: JSON.stringify({ transactionIds }),
  })

export const splitTransactionSourceApi = (input: {
  transactionId: string
  emailId: string
}) =>
  apiFetch<{ transactionId: string }>(
    `/api/transactions/${encodeURIComponent(input.transactionId)}/split`,
    {
      method: "POST",
      body: JSON.stringify({ emailId: input.emailId }),
    }
  )

type BulkUpdateTransactionsInput = {
  transactionIds: string[]
  account_id?: string | null
  category?: string
  tag_ids?: string[]
  markReviewed?: boolean
  expectedUpdatedAt?: Record<string, string>
}

const BULK_UPDATE_OPTIONAL_KEYS = [
  "account_id",
  "category",
  "tag_ids",
  "markReviewed",
  "expectedUpdatedAt",
] as const

function copyDefinedFields<T extends object>(
  body: Record<string, unknown>,
  input: T,
  keys: readonly (keyof T)[]
) {
  for (const key of keys) {
    if (input[key] !== undefined) body[String(key)] = input[key]
  }
}

function buildBulkUpdateBody(input: BulkUpdateTransactionsInput) {
  const body: Record<string, unknown> = {
    transactionIds: input.transactionIds,
  }
  copyDefinedFields(body, input, BULK_UPDATE_OPTIONAL_KEYS)
  return body
}

export const bulkUpdateTransactionsApi = (input: BulkUpdateTransactionsInput) =>
  apiFetch<BulkUpdateTransactionsResult>("/api/transactions/bulk", {
    method: "POST",
    body: JSON.stringify(buildBulkUpdateBody(input)),
  })

export const duplicateMergeTransactionsApi = (input: {
  keepTransactionId: string
  dropTransactionId: string
  account_id?: string | null
  expectedUpdatedAt?: Record<string, string>
}) => {
  const body: Record<string, unknown> = {
    mode: "duplicate",
    keepTransactionId: input.keepTransactionId,
    dropTransactionId: input.dropTransactionId,
  }
  copyDefinedFields(body, input, ["account_id", "expectedUpdatedAt"] as const)
  return apiFetch<MergeTransactionResult>("/api/transactions/merge", {
    method: "POST",
    body: JSON.stringify(body),
  })
}

export const combineTransactionsApi = (input: {
  transactionIds: string[]
  remark: string
  remark_user_edited?: boolean
  category?: string
  tag_ids?: string[]
  tag_names?: string[]
  account_id?: string | null
  occurred_at_utc: string
  note?: string | null
  expectedUpdatedAt?: Record<string, string>
}) =>
  apiFetch<MergeTransactionResult>("/api/transactions/merge", {
    method: "POST",
    body: JSON.stringify({ mode: "combine", ...input }),
  })

export const enrichTransactionsApi = (
  input: { transactionIds: string[] },
  options?: { signal?: AbortSignal }
) =>
  apiFetch<TransactionEnrichmentPreview>("/api/transactions/enrich", {
    method: "POST",
    body: JSON.stringify(input),
    signal: options?.signal,
  })

export const markTransactionsReviewedApi = (transactionIds: string[]) =>
  apiFetch<{ updatedCount: number }>("/api/transactions/review", {
    method: "POST",
    body: JSON.stringify({ transactionIds }),
  })

export function invalidateTransactionRelatedQueries(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: ["transactions"] })
  void queryClient.invalidateQueries({ queryKey: ["spending"] })
  void queryClient.invalidateQueries({ queryKey: ["accounts"] })
  void queryClient.invalidateQueries({ queryKey: ["categories"] })
  void queryClient.invalidateQueries({ queryKey: ["tags"] })
}

export type ImportManualTransactionRowInput = {
  kind: "expense" | "income"
  amount_minor: number
  currency?: string
  occurred_at_utc: string
  remark: string
  category?: string
  tag_names?: string[]
  note?: string
}

type ImportManualTransactionsResponse = {
  importedCount: number
  ids: string[]
}

export const importManualTransactionsApi = (input: {
  account_id: string
  transactions: ImportManualTransactionRowInput[]
}) =>
  apiFetch<ImportManualTransactionsResponse>("/api/transactions/import", {
    method: "POST",
    body: JSON.stringify(input),
  })
