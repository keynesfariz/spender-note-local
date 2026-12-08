import { useMemo } from "react"
import type { TagSummary } from "@/lib/api/types.generated"

export function normalizeTagName(name: string) {
  return name.trim().toLowerCase()
}

function dedupeDraftTagNames(
  names: string[],
  tagByName: Map<string, TagSummary>
): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of names) {
    const trimmed = raw.trim()
    if (!trimmed) continue
    const key = normalizeTagName(trimmed)
    if (tagByName.has(key) || seen.has(key)) continue
    seen.add(key)
    result.push(trimmed)
  }
  return result
}

export function useTagSelectionState(
  tags: TagSummary[],
  selectedTagIds: string[],
  draftTagNames: string[],
  sessionDraftNames: string[],
  searchName: string
) {
  const selectedSet = useMemo(() => new Set(selectedTagIds), [selectedTagIds])
  const tagById = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags])
  const selectedTags = useMemo(
    () =>
      selectedTagIds.flatMap((id) => {
        const tag = tagById.get(id)
        return tag ? [tag] : []
      }),
    [selectedTagIds, tagById]
  )
  const tagByName = useMemo(() => {
    const byName = new Map<string, TagSummary>()
    for (const tag of tags) {
      const name = normalizeTagName(tag.name)
      if (!byName.has(name)) byName.set(name, tag)
    }
    return byName
  }, [tags])
  const activeDraftNames = useMemo(
    () => dedupeDraftTagNames(draftTagNames, tagByName),
    [draftTagNames, tagByName]
  )
  const activeDraftSet = useMemo(
    () => new Set(activeDraftNames.map(normalizeTagName)),
    [activeDraftNames]
  )
  const popoverDraftNames = useMemo(
    () =>
      dedupeDraftTagNames(
        [...sessionDraftNames, ...activeDraftNames],
        tagByName
      ),
    [sessionDraftNames, activeDraftNames, tagByName]
  )
  const filteredTags = useMemo(() => {
    if (!searchName) return tags
    return tags.filter((tag) => tag.name.toLowerCase().includes(searchName))
  }, [tags, searchName])
  const filteredDraftNames = useMemo(() => {
    if (!searchName) return popoverDraftNames
    return popoverDraftNames.filter((name) =>
      name.toLowerCase().includes(searchName)
    )
  }, [popoverDraftNames, searchName])

  const matchingTag = tagByName.get(searchName)
  const matchingDraft = searchName
    ? popoverDraftNames.find((name) => normalizeTagName(name) === searchName)
    : undefined

  return {
    selectedSet,
    selectedTags,
    activeDraftNames,
    activeDraftSet,
    filteredTags,
    filteredDraftNames,
    matchingTag,
    matchingDraft,
  }
}
