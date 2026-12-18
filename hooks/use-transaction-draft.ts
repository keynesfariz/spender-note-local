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
import type {
  AccountOption,
  TagSummary,
  TransactionListItem,
} from "@/lib/api/types.generated"
import { getErrorMessage } from "@/lib/errors"
import type { NumberFormatConfig } from "@/lib/number-format"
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

type DraftAction = Parameters<typeof transactionDraftReducer>[1]

function useDraftActions(dispatch: Dispatch<DraftAction>) {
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
    [dispatch]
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
      [dispatch]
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
    [dispatch]
  )

  const resetInspector = useCallback(
    (
      tx: TransactionListItem,
      timezone: string | null | undefined,
      numberFormat: NumberFormatConfig
    ) => {
      dispatch({ type: "reset_inspector", tx, timezone, numberFormat })
    },
    [dispatch]
  )

  const resetCombine = useCallback(
    (
      transactions: readonly TransactionListItem[],
      timezone?: string | null,
      accounts?: readonly AccountOption[]
    ) => {
      dispatch({ type: "reset_combine", transactions, timezone, accounts })
    },
    [dispatch]
  )

  const setTagCreatePending = useCallback(
    (pending: boolean) => {
      dispatch({ type: "set_tag_create_pending", pending })
    },
    [dispatch]
  )

  return {
    edit,
    onSelectedTagIdsChange,
    onDraftTagNamesChange,
    resetInspector,
    resetCombine,
    setTagCreatePending,
  }
}

type MagicEnrichInput = {
  transactionIds: string[]
  timezone?: string | null
  extraDisabled?: boolean
  onStart?: () => void
  onError?: (message: string) => void
}

async function executeMagicEnrich(opts: {
  input: MagicEnrichInput
  controller: AbortController
  isStale: () => boolean
  queryClient: QueryClient
  dispatch: Dispatch<DraftAction>
}) {
  const { input, controller, isStale, queryClient, dispatch } = opts
  try {
    const preview = await enrichTransactionsApi(
      { transactionIds: input.transactionIds },
      { signal: controller.signal }
    )
    if (isStale()) return
    const knownTags = syncPreviewTagsToCache(queryClient, preview.existing_tags)
    dispatch({
      type: "magic_apply",
      preview,
      knownTags,
      timezone: input.timezone,
    })
  } catch (err) {
    if (isStale() || isAbortError(err)) return
    dispatch({ type: "magic_clear" })
    input.onError?.(
      getErrorMessage(err, "Failed to enrich transaction with Magic LLM.")
    )
  }
}

function useMagicEnrich(
  tagCreatePending: boolean,
  dispatch: Dispatch<DraftAction>,
  queryClient: QueryClient
) {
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

  const runMagicEnrich = useCallback(
    async (input: MagicEnrichInput) => {
      const extraDisabled = input.extraDisabled ?? false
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
      input.onStart?.()
      setIsEnriching(true)

      try {
        await executeMagicEnrich({
          input,
          controller,
          isStale: () => reqSeq !== seqRef.current || controller.signal.aborted,
          queryClient,
          dispatch,
        })
      } finally {
        if (reqSeq === seqRef.current) {
          abortRef.current = null
          setIsEnriching(false)
        }
      }
    },
    [tagCreatePending, isEnriching, queryClient, dispatch]
  )

  return { isEnriching, abortEnrichment, runMagicEnrich }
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

  const actions = useDraftActions(dispatch)
  const enrichment = useMagicEnrich(
    draft.tagCreatePending,
    dispatch,
    queryClient
  )

  return {
    draft,
    hasDraft: draft.edits.size > 0,
    ...enrichment,
    ...actions,
  }
}
