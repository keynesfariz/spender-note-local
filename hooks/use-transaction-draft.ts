"use client"

import { useQueryClient } from "@tanstack/react-query"
import {
  useCallback,
  useReducer,
  type Dispatch,
  type SetStateAction,
} from "react"

import { useMagicEnrich } from "@/components/transactions/magic-enrich"
import { patchTagsQueryCache, tagsQuery } from "@/lib/api/tags"
import type {
  TagSummary,
  TransactionListItem,
} from "@/lib/api/types.generated"
import {
  canStartMagicEnrich,
  createEmptyDraft,
  transactionDraftReducer,
  type InspectorDraftField,
  type TransactionDraftEditableValues,
  type TransactionDraftState,
} from "@/lib/transaction-draft"

export function useTransactionDraft(
  initialStateFactory?: () => TransactionDraftState
) {
  const queryClient = useQueryClient()
  const [draft, dispatch] = useReducer(
    transactionDraftReducer,
    undefined,
    initialStateFactory ?? createEmptyDraft
  )
  const { isEnriching, abortEnrichment, runEnrichment } = useMagicEnrich()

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
    useCallback(
      (value) => {
        dispatch({
          type: "edit",
          field: "tags",
          patch: (current) => ({
            selectedTagIds:
              typeof value === "function"
                ? value(current.selectedTagIds)
                : value,
          }),
        })
      },
      []
    )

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
    ({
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
      runEnrichment({
        transactionIds,
        onStart: () => {
          dispatch({ type: "magic_start" })
          onStart?.()
        },
        onSuccess: (preview) => {
          const knownTags =
            queryClient.getQueryData<TagSummary[]>(tagsQuery().queryKey) ?? []
          if (preview.existing_tags?.length) {
            const addedToCache = patchTagsQueryCache(
              queryClient,
              preview.existing_tags,
              new Date().toISOString()
            )
            if (addedToCache) {
              void queryClient.invalidateQueries({
                queryKey: tagsQuery().queryKey,
              })
            }
          }
          dispatch({
            type: "magic_apply",
            preview,
            knownTags,
            timezone,
          })
        },
        onError: (msg) => {
          dispatch({ type: "magic_clear" })
          onError?.(msg)
        },
      })
    },
    [tagCreatePending, isEnriching, queryClient, runEnrichment]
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
