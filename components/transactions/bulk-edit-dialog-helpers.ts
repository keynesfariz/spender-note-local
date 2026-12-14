import type {
  TagSummary,
  TransactionTagItem,
} from "@/lib/api/types.generated"
import {
  hasBulkEditChanges,
  type BulkEditDraftState,
} from "@/lib/transaction-bulk-edit"
import type { SetStateAction } from "react"

export function mergeTagOptions(
  queryTags: readonly TagSummary[] | undefined,
  fallbackTags: readonly TransactionTagItem[]
): TagSummary[] {
  const byId = new Map<string, TagSummary>()
  for (const tag of fallbackTags) {
    byId.set(tag.id, { ...tag, transaction_count: 0, created_at_utc: "" })
  }
  for (const tag of queryTags ?? []) {
    byId.set(tag.id, tag)
  }
  return [...byId.values()]
}

export function canApplyBulkEdit(
  state: BulkEditDraftState,
  tagCreatePending: boolean,
  isPending: boolean
): boolean {
  return hasBulkEditChanges(state) && !tagCreatePending && !isPending
}

export function resolveNextTagIds(
  current: readonly string[],
  action: SetStateAction<string[]>
): string[] {
  return typeof action === "function" ? action([...current]) : action
}
