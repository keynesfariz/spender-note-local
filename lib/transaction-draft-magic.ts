import type {
  TagSummary,
  TransactionEnrichmentPreview,
} from "./api/types.generated"
import { utcToDateInputValue, utcToTimeInputValue } from "./format"
import type {
  InspectorDraftField,
  MagicField,
  TransactionDraftState,
} from "./transaction-draft-types"

function areSortedStringsEqual(
  prev: readonly string[],
  next: readonly string[]
): boolean {
  if (prev.length !== next.length) return false
  if (prev.length === 0) return true
  const prevSorted = prev.toSorted()
  const nextSorted = next.toSorted()
  return prevSorted.every((val, i) => val === nextSorted[i])
}

function buildKnownTagIndex(
  knownTags: readonly TagSummary[],
  selectedSet: ReadonlySet<string>
): {
  knownByLower: Map<string, TagSummary>
  selectedNamesLower: Set<string>
} {
  const knownByLower = new Map<string, TagSummary>()
  const selectedNamesLower = new Set<string>()
  for (const tag of knownTags) {
    const lower = tag.name.trim().toLowerCase()
    knownByLower.set(lower, tag)
    if (selectedSet.has(tag.id)) {
      selectedNamesLower.add(lower)
    }
  }
  return { knownByLower, selectedNamesLower }
}

function resolveDraftTagNames(
  rawDraftNames: readonly string[],
  knownByLower: ReadonlyMap<string, TagSummary>,
  selectedNamesLower: ReadonlySet<string>,
  selectTagId: (id: string) => void
): string[] {
  const nextDrafts: string[] = []
  const seenDraftLower = new Set<string>()
  for (const rawName of rawDraftNames) {
    const trimmed = rawName.trim()
    if (!trimmed) continue
    const lower = trimmed.toLowerCase()
    if (seenDraftLower.has(lower)) continue

    const known = knownByLower.get(lower)
    if (known) {
      selectTagId(known.id)
      continue
    }
    if (selectedNamesLower.has(lower)) continue

    seenDraftLower.add(lower)
    nextDrafts.push(trimmed)
  }
  return nextDrafts
}

function createTagSelector(currentSelectedTagIds: string[]) {
  let nextSelected: string[] | null = null
  const selectedSet = new Set(currentSelectedTagIds)
  const selectTagId = (id: string) => {
    if (selectedSet.has(id)) return
    selectedSet.add(id)
    nextSelected ??= [...currentSelectedTagIds]
    nextSelected.push(id)
  }
  return {
    selectedSet,
    selectTagId,
    getResult: () => ({
      nextSelectedTagIds: nextSelected ?? currentSelectedTagIds,
      selectedChanged: nextSelected !== null,
    }),
  }
}

function mergeEnrichedPreviewTags(
  preview: TransactionEnrichmentPreview,
  currentSelectedTagIds: string[],
  currentDraftTagNames: string[],
  knownTags: readonly TagSummary[]
): {
  nextSelectedTagIds: string[]
  nextDraftTagNames: string[]
  tagsChanged: boolean
} {
  const { selectedSet, selectTagId, getResult } = createTagSelector(
    currentSelectedTagIds
  )
  const { knownByLower, selectedNamesLower } = buildKnownTagIndex(
    knownTags,
    selectedSet
  )

  for (const matched of preview.existing_tags ?? []) {
    selectTagId(matched.id)
    selectedNamesLower.add(matched.name.trim().toLowerCase())
  }

  const nextDrafts = resolveDraftTagNames(
    preview.draft_tag_names ?? [],
    knownByLower,
    selectedNamesLower,
    selectTagId
  )

  const { nextSelectedTagIds, selectedChanged } = getResult()
  const draftsChanged = !areSortedStringsEqual(currentDraftTagNames, nextDrafts)

  return {
    nextSelectedTagIds,
    nextDraftTagNames: draftsChanged ? nextDrafts : currentDraftTagNames,
    tagsChanged: selectedChanged || draftsChanged,
  }
}

function resolveEnrichedDateTimeInputs(
  occurredAtUtc: string | null | undefined,
  timezone: string | null | undefined,
  fallbackDate: string,
  fallbackTime: string
): { date: string; time: string } {
  if (!occurredAtUtc) return { date: fallbackDate, time: fallbackTime }
  const nextDate = utcToDateInputValue(occurredAtUtc, timezone)
  const nextTime = utcToTimeInputValue(occurredAtUtc, timezone)
  if (!nextDate || !nextTime) return { date: fallbackDate, time: fallbackTime }
  return { date: nextDate, time: nextTime }
}

function addEditField(
  baseEdits: ReadonlySet<InspectorDraftField>,
  mutableEdits: Set<InspectorDraftField> | null,
  editField: InspectorDraftField
): Set<InspectorDraftField> | null {
  if (baseEdits.has(editField)) return mutableEdits
  const next = mutableEdits ?? new Set(baseEdits)
  next.add(editField)
  return next
}

function computeMagicFieldDiff(
  edits: ReadonlySet<InspectorDraftField>,
  fieldUpdates: readonly [boolean, MagicField, InspectorDraftField][]
): {
  changed: Set<MagicField>
  nextEdits: ReadonlySet<InspectorDraftField>
  magicStatus: string
} {
  const changed = new Set<MagicField>()
  let nextEdits: Set<InspectorDraftField> | null = null
  for (const [isChanged, magicField, editField] of fieldUpdates) {
    if (!isChanged) continue
    changed.add(magicField)
    nextEdits = addEditField(edits, nextEdits, editField)
  }
  const magicStatus = changed.size
    ? `Magic updated: ${[...changed].join(", ")}. Review before saving.`
    : "Magic made no changes."
  return { changed, nextEdits: nextEdits ?? edits, magicStatus }
}

function resolvePreviewValues(
  state: TransactionDraftState,
  preview: TransactionEnrichmentPreview,
  timezone?: string | null
) {
  const resolvedTimezone =
    timezone !== undefined ? timezone : state.baseline?.timezone
  const { date: nextDate, time: nextTime } = resolveEnrichedDateTimeInputs(
    preview.occurred_at_utc,
    resolvedTimezone,
    state.date,
    state.time
  )
  return {
    remarkChanged: state.remark.trim() !== preview.remark.trim(),
    nextDate,
    nextTime,
    nextNote: preview.note ?? "",
  }
}

export function applyMagicPreview(
  state: TransactionDraftState,
  preview: TransactionEnrichmentPreview,
  knownTags: readonly TagSummary[],
  timezone?: string | null
): TransactionDraftState {
  const { remarkChanged, nextDate, nextTime, nextNote } = resolvePreviewValues(
    state,
    preview,
    timezone
  )
  const { nextSelectedTagIds, nextDraftTagNames, tagsChanged } =
    mergeEnrichedPreviewTags(
      preview,
      state.selectedTagIds,
      state.draftTagNames,
      knownTags
    )

  const { changed, nextEdits, magicStatus } = computeMagicFieldDiff(
    state.edits,
    [
      [remarkChanged, "Remark", "remark"],
      [state.category !== preview.category, "Category", "category"],
      [state.date !== nextDate, "Date", "date"],
      [state.time !== nextTime, "Time", "date"],
      [state.note.trim() !== nextNote.trim(), "Note", "note"],
      [tagsChanged, "Tags", "tags"],
    ]
  )

  return {
    ...state,
    edits: nextEdits,
    remark: preview.remark,
    remarkUserEdited: remarkChanged ? false : state.remarkUserEdited,
    category: preview.category,
    date: nextDate,
    time: nextTime,
    note: nextNote,
    selectedTagIds: nextSelectedTagIds,
    draftTagNames: nextDraftTagNames,
    magicStatus,
    magicChangedFields: changed,
  }
}

export function clearMagicState(
  state: TransactionDraftState
): TransactionDraftState {
  if (state.magicStatus === null && state.magicChangedFields.size === 0) {
    return state
  }
  return {
    ...state,
    magicStatus: null,
    magicChangedFields: new Set<MagicField>(),
  }
}

export function canStartMagicEnrich(
  state: Pick<TransactionDraftState, "tagCreatePending">,
  {
    isEnriching,
    extraDisabled = false,
  }: { isEnriching: boolean; extraDisabled?: boolean }
): boolean {
  return !state.tagCreatePending && !isEnriching && !extraDisabled
}
