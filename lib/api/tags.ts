import { queryOptions, type QueryClient } from "@tanstack/react-query"
import { apiFetch } from "./client"
import type { TagSummary, TransactionTagItem } from "./types.generated"

export const tagsQuery = () =>
  queryOptions({
    queryKey: ["tags"] as const,
    queryFn: () => apiFetch<TagSummary[]>("/api/tags"),
  })

export const createTagApi = (input: { name: string }) =>
  apiFetch<TagSummary>("/api/tags", {
    method: "POST",
    body: JSON.stringify(input),
  })

export const updateTagApi = (input: { id: string; name: string }) =>
  apiFetch<TagSummary>(`/api/tags/${encodeURIComponent(input.id)}`, {
    method: "PATCH",
    body: JSON.stringify({ name: input.name }),
  })

export const deleteTagApi = (id: string) =>
  apiFetch<{ ok: boolean }>(`/api/tags/${encodeURIComponent(id)}`, {
    method: "DELETE",
  })

export const deleteTagsApi = (tagIds: string[]) =>
  apiFetch<{ deletedCount: number }>("/api/tags/delete", {
    method: "POST",
    body: JSON.stringify({ tagIds }),
  })

export function patchTagsQueryCache(
  queryClient: QueryClient,
  tags: readonly TransactionTagItem[],
  fallbackCreatedAtUtc: string
): boolean {
  if (tags.length === 0) return false
  let missingOrAdded = false
  queryClient.setQueryData<TagSummary[]>(tagsQuery().queryKey, (prev) => {
    if (!prev) {
      missingOrAdded = true
      return prev
    }
    let next: TagSummary[] | undefined
    const knownIds = new Set(prev.map((tag) => tag.id))
    for (const tag of tags) {
      if (!knownIds.has(tag.id)) {
        knownIds.add(tag.id)
        next ??= [...prev]
        next.push({
          id: tag.id,
          name: tag.name,
          transaction_count: 1,
          created_at_utc: fallbackCreatedAtUtc,
        })
        missingOrAdded = true
      }
    }
    return next ? next.sort((a, b) => a.name.localeCompare(b.name)) : prev
  })
  return missingOrAdded
}
