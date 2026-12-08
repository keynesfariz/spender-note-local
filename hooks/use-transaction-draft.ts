"use client"

import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react"

import { patchTagsQueryCache, tagsQuery } from "@/lib/api/tags"
import { enrichTransactionsApi } from "@/lib/api/transactions"
import type { TagSummary, TransactionListItem } from "@/lib/api/types.generated"
import { getErrorMessage } from "@/lib/errors"
import {
  canStartMagicEnrich,
  createEmptyDraft,
  transactionDraftReducer,
  type InspectorDraftField,
  type TransactionDraftEditableValues,
  type TransactionDraftState,
} from "@/lib/transaction-draft"

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError"
}

function syncPreviewTagsToCache(
  queryClient: QueryClient,
  existingTags: Parameters<typeof patchTagsQueryCache>[1] | undefined
): TagSummary[] {
  const queryKey = tagsQuery().queryKey
  const knownTags = queryClient.getQueryData<TagSummary[]>(queryKey) ?? []
  if (!existingTags?.length) return knownTags

  const addedToCache = patchTagsQueryCache(
    queryClient,
    existingTags,
    new Date().toISOString()
  )
  if (addedToCache) {
    void queryClient.invalidateQueries({ queryKey })
  }
  return knownTags
}

export function useTransactionDraft(
  initialStateFactory?: () => TransactionDraftState
) {
  const queryClient = useQueryClient()
  const [draft, dispatch] = useReducer(
    transactionDraftReducer,
    undefined,
    initialStateFactory ?? createEmptyDraft
  )

  const [isEnriching, setIsEnriching] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const seqRef = useRef(0)

  const abortEnrichment = useCallback(() => {
    seqRef.current += 1
    abortRef.current?.abort()
    abortRef.current = null
    setIsEnriching(false)
  }, [])

  useEffect(() => {
    return () => {
      seqRef.current += 1
      abortRef.current?.abort()
      abortRef.current = null
    }
  }, [])

  const edit = useCallback(
    (
      field: InspectorDraftField,
      patch:
        | Partial<TransactionDraftEditableValues>
        | ((
            current: TransactionDraftEditableValues
          ) => Partial<TransactionDraftEditableValues>)
    ) => {
      dispatch({ type: "edit", field, patch })
    },
    []
  )

  const onSelectedTagIdsChange: Dispatch<SetStateAction<string[]>> =
    useCallback((value) => {
      dispatch({
        type: "edit",
        field: "tags",
        patch: (current) => ({
          selectedTagIds:
            typeof value === "function" ? value(current.selectedTagIds) : value,
        }),
      })
    }, [])

  const onDraftTagNamesChange: Dispatch<SetStateAction<string[]>> = useCallback(
    (value) => {
      dispatch({
        type: "edit",
        field: "tags",
        patch: (current) => ({
          draftTagNames:
            typeof value === "function" ? value(current.draftTagNames) : value,
        }),
      })
    },
    []
  )

  const resetInspector = useCallback(
    (tx: TransactionListItem, timezone?: string | null) => {
      dispatch({ type: "reset_inspector", tx, timezone })
    },
    []
  )

  const resetCombine = useCallback(
    (
      transactions: readonly TransactionListItem[],
      timezone?: string | null
    ) => {
      dispatch({ type: "reset_combine", transactions, timezone })
    },
    []
  )

  const setTagCreatePending = useCallback((pending: boolean) => {
    dispatch({ type: "set_tag_create_pending", pending })
  }, [])

  const formatAmount = useCallback(() => {
    dispatch({ type: "format_amount" })
  }, [])

  const { tagCreatePending } = draft

  const runMagicEnrich = useCallback(
    async ({
      transactionIds,
      timezone,
      extraDisabled = false,
      onStart,
      onError,
    }: {
      transactionIds: string[]
      timezone?: string | null
      extraDisabled?: boolean
      onStart?: () => void
      onError?: (message: string) => void
    }) => {
      if (
        !canStartMagicEnrich(
          { tagCreatePending },
          { isEnriching, extraDisabled }
        )
      ) {
        return
      }

      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      const reqSeq = ++seqRef.current

      dispatch({ type: "magic_start" })
      onStart?.()
      setIsEnriching(true)

      const isStale = () =>
        reqSeq !== seqRef.current || controller.signal.aborted

      try {
        const preview = await enrichTransactionsApi(
          { transactionIds },
          { signal: controller.signal }
        )
        if (isStale()) return
        const knownTags = syncPreviewTagsToCache(
          queryClient,
          preview.existing_tags
        )
        dispatch({
          type: "magic_apply",
          preview,
          knownTags,
          timezone,
        })
      } catch (err) {
        if (isStale() || isAbortError(err)) return
        dispatch({ type: "magic_clear" })
        onError?.(
          getErrorMessage(err, "Failed to enrich transaction with Magic LLM.")
        )
      } finally {
        if (reqSeq === seqRef.current) {
          abortRef.current = null
          setIsEnriching(false)
        }
      }
    },
    [tagCreatePending, isEnriching, queryClient]
  )

  return {
    draft,
    hasDraft: draft.edits.size > 0,
    isEnriching,
    abortEnrichment,
    edit,
    onSelectedTagIdsChange,
    onDraftTagNamesChange,
    resetInspector,
    resetCombine,
    setTagCreatePending,
    formatAmount,
    runMagicEnrich,
  }
}
