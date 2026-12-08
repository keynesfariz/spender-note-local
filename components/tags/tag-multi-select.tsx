"use client"

import { IconTooltip } from "@/components/icon-tooltip"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { PlusIcon, TagIcon, XIcon } from "lucide-react"
import {
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { createTagApi, tagsQuery } from "@/lib/api/tags"
import { type TagSummary } from "@/lib/api/types.generated"
import { useTagSelectionState } from "./use-tag-selection-state"

const EMPTY_DRAFT_TAG_NAMES: string[] = []
const tagsQueryKey = tagsQuery().queryKey

function normalizeTagName(name: string) {
  return name.trim().toLowerCase()
}

function TagOptionList({
  filteredTags,
  filteredDraftNames,
  trimmedSearch,
  selectedSet,
  activeDraftSet,
  onToggleTag,
  onToggleDraftTag,
}: {
  filteredTags: TagSummary[]
  filteredDraftNames: string[]
  trimmedSearch: string
  selectedSet: ReadonlySet<string>
  activeDraftSet: ReadonlySet<string>
  onToggleTag: (tag: TagSummary) => void
  onToggleDraftTag: (name: string) => void
}) {
  const isEmpty = filteredTags.length === 0 && filteredDraftNames.length === 0

  if (isEmpty) {
    return (
      <div className="max-h-48 space-y-1 overflow-y-auto">
        <p className="py-2 text-center text-xs text-muted-foreground">
          {trimmedSearch
            ? "No matching tags."
            : "No tags yet. Type a name above to create one."}
        </p>
      </div>
    )
  }

  return (
    <div className="max-h-48 space-y-1 overflow-y-auto">
      {filteredDraftNames.map((name) => {
        const lower = name.toLowerCase()
        return (
          <label
            key={`draft-opt:${lower}`}
            className="flex cursor-pointer items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-muted"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Checkbox
                checked={activeDraftSet.has(lower)}
                onCheckedChange={() => onToggleDraftTag(name)}
              />
              <span className="truncate">{name}</span>
            </span>
            <span className="shrink-0 text-[10px] text-muted-foreground">
              New
            </span>
          </label>
        )
      })}
      {filteredTags.map((tag) => (
        <label
          key={tag.id}
          className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-muted"
        >
          <Checkbox
            checked={selectedSet.has(tag.id)}
            onCheckedChange={() => onToggleTag(tag)}
          />
          <span className="truncate">{tag.name}</span>
        </label>
      ))}
    </div>
  )
}

function SelectedTagBadges({
  selectedTags,
  activeDraftNames,
  disabled,
  onToggleTag,
  onToggleDraftTag,
}: {
  selectedTags: TagSummary[]
  activeDraftNames: string[]
  disabled: boolean
  onToggleTag: (tag: TagSummary) => void
  onToggleDraftTag: (name: string) => void
}) {
  if (selectedTags.length === 0 && activeDraftNames.length === 0) return null

  return (
    <div className="flex flex-wrap gap-1.5">
      {selectedTags.map((tag) => (
        <Badge key={tag.id} variant="secondary" className="gap-1 pr-1">
          <span>{tag.name}</span>
          <IconTooltip label="Remove tag">
            <button
              type="button"
              disabled={disabled}
              aria-label={`Remove tag ${tag.name}`}
              onClick={() => onToggleTag(tag)}
              className="rounded-xs p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
            >
              <XIcon className="size-3" />
            </button>
          </IconTooltip>
        </Badge>
      ))}
      {activeDraftNames.map((name) => (
        <Badge
          key={`draft:${name.toLowerCase()}`}
          variant="outline"
          className="gap-1 border-dashed pr-1"
        >
          <span>{name}</span>
          <span className="text-[10px] text-muted-foreground">New</span>
          <button
            type="button"
            disabled={disabled}
            aria-label={`Remove draft tag ${name}`}
            onClick={() => onToggleDraftTag(name)}
            className="rounded-xs p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
          >
            <XIcon className="size-3" />
          </button>
        </Badge>
      ))}
    </div>
  )
}

function useCreateTagMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => createTagApi({ name }),
    onSuccess: (created) => {
      queryClient.setQueryData(tagsQueryKey, (prev) => {
        if (!prev) return [created]
        if (prev.some((t) => t.id === created.id)) return prev
        return [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
      })
      void queryClient.invalidateQueries({ queryKey: tagsQueryKey })
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: tagsQueryKey })
    },
  })
}



function TagPopoverBody({
  searchInputRef,
  search,
  trimmedSearch,
  createError,
  isCreating,
  disabled,
  canCreateNewTag,
  filteredTags,
  filteredDraftNames,
  selectedSet,
  activeDraftSet,
  onSearchChange,
  onAddTypedTag,
  onToggleTag,
  onToggleDraftTag,
}: {
  searchInputRef: React.RefObject<HTMLInputElement | null>
  search: string
  trimmedSearch: string
  createError: string | null
  isCreating: boolean
  disabled: boolean
  canCreateNewTag: boolean
  filteredTags: TagSummary[]
  filteredDraftNames: string[]
  selectedSet: ReadonlySet<string>
  activeDraftSet: ReadonlySet<string>
  onSearchChange: (value: string) => void
  onAddTypedTag: () => void
  onToggleTag: (tag: TagSummary) => void
  onToggleDraftTag: (name: string) => void
}) {
  return (
    <div className="space-y-2.5">
      <Input
        ref={searchInputRef}
        type="text"
        value={search}
        readOnly={isCreating}
        onChange={(e) => onSearchChange(e.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return
          event.preventDefault()
          if (
            event.nativeEvent.isComposing ||
            event.nativeEvent.keyCode === 229
          ) {
            return
          }
          onAddTypedTag()
        }}
        placeholder="Search or create tag..."
        aria-label="Search or create tag"
      />

      {createError && (
        <p role="alert" className="text-xs text-destructive">
          {createError}
        </p>
      )}

      <TagOptionList
        filteredTags={filteredTags}
        filteredDraftNames={filteredDraftNames}
        trimmedSearch={trimmedSearch}
        selectedSet={selectedSet}
        activeDraftSet={activeDraftSet}
        onToggleTag={onToggleTag}
        onToggleDraftTag={onToggleDraftTag}
      />

      {canCreateNewTag && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="w-full justify-start"
          disabled={disabled || isCreating}
          onClick={() => {
            searchInputRef.current?.focus()
            onAddTypedTag()
          }}
        >
          <PlusIcon className="mr-1.5 size-3.5" />
          {isCreating ? "Creating..." : `+ Create "${trimmedSearch}"`}
        </Button>
      )}
    </div>
  )
}

export function TagMultiSelect({
  tags,
  selectedTagIds,
  onChange,
  draftTagNames = EMPTY_DRAFT_TAG_NAMES,
  onDraftTagNamesChange,
  onCreatePendingChange,
  disabled = false,
}: {
  tags: TagSummary[]
  selectedTagIds: string[]
  onChange: Dispatch<SetStateAction<string[]>>
  draftTagNames?: string[]
  onDraftTagNamesChange?: Dispatch<SetStateAction<string[]>>
  onCreatePendingChange: (pending: boolean) => void
  disabled?: boolean
}) {
  const searchInputRef = useRef<HTMLInputElement>(null)
  const creatingTagRef = useRef(false)
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [createError, setCreateError] = useState<string | null>(null)
  const [sessionDraftNames, setSessionDraftNames] = useState<string[]>([])

  const trimmedSearch = search.trim()
  const searchName = trimmedSearch.toLowerCase()
  const selection = useTagSelectionState(
    tags,
    selectedTagIds,
    draftTagNames,
    sessionDraftNames,
    searchName
  )
  const createTagMutation = useCreateTagMutation()

  function selectTag(tag: TagSummary) {
    onChange((ids) => (ids.includes(tag.id) ? ids : [...ids, tag.id]))
    if (onDraftTagNamesChange) {
      const name = normalizeTagName(tag.name)
      onDraftTagNamesChange((drafts) =>
        drafts.some((draft) => normalizeTagName(draft) === name)
          ? drafts.filter((draft) => normalizeTagName(draft) !== name)
          : drafts
      )
    }
  }

  function toggleTag(tag: TagSummary) {
    if (selection.selectedSet.has(tag.id)) {
      onChange((ids) => ids.filter((id) => id !== tag.id))
    } else {
      selectTag(tag)
    }
  }

  function selectDraftTag(name: string) {
    const needle = normalizeTagName(name)
    onDraftTagNamesChange?.((drafts) =>
      drafts.some((draft) => normalizeTagName(draft) === needle)
        ? drafts
        : [...drafts, name]
    )
  }

  function toggleDraftTag(name: string) {
    const needle = normalizeTagName(name)
    if (selection.activeDraftSet.has(needle)) {
      onDraftTagNamesChange?.((drafts) =>
        drafts.filter((draft) => normalizeTagName(draft) !== needle)
      )
      return
    }
    selectDraftTag(name)
  }

  function addTypedTag() {
    if (disabled || !trimmedSearch || creatingTagRef.current) return
    setCreateError(null)
    if (selection.matchingTag) {
      selectTag(selection.matchingTag)
      setSearch("")
      return
    }
    if (selection.matchingDraft) {
      selectDraftTag(selection.matchingDraft)
      setSearch("")
      return
    }

    creatingTagRef.current = true
    onCreatePendingChange(true)
    // Per-call callbacks run only while the initiating picker is mounted.
    createTagMutation.mutate(trimmedSearch, {
      onSuccess: (tag) => {
        selectTag(tag)
        setSearch("")
      },
      onError: (error) => {
        setCreateError(error.message || "Failed to create tag.")
      },
      onSettled: () => {
        creatingTagRef.current = false
        onCreatePendingChange(false)
      },
    })
  }

  const totalSelectedCount =
    selection.selectedTags.length + selection.activeDraftNames.length
  const canCreateNewTag = Boolean(
    trimmedSearch && !selection.matchingTag && !selection.matchingDraft
  )

  return (
    <div className="space-y-2">
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (next) {
            setSessionDraftNames(selection.activeDraftNames)
            return
          }
          setSessionDraftNames([])
          if (!creatingTagRef.current && !createError) setSearch("")
        }}
      >
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              className="w-full justify-start font-normal text-muted-foreground"
            />
          }
        >
          <TagIcon className="mr-1.5 size-3.5" />
          {totalSelectedCount > 0
            ? `Tags (${totalSelectedCount} selected)`
            : "Add tags..."}
        </PopoverTrigger>

        <PopoverContent
          align="start"
          initialFocus={searchInputRef}
          className="w-72 max-w-(--available-width) p-3"
        >
          <TagPopoverBody
            searchInputRef={searchInputRef}
            search={search}
            trimmedSearch={trimmedSearch}
            createError={createError}
            isCreating={createTagMutation.isPending}
            disabled={disabled}
            canCreateNewTag={canCreateNewTag}
            filteredTags={selection.filteredTags}
            filteredDraftNames={selection.filteredDraftNames}
            selectedSet={selection.selectedSet}
            activeDraftSet={selection.activeDraftSet}
            onSearchChange={(value) => {
              setSearch(value)
              if (createError) setCreateError(null)
            }}
            onAddTypedTag={addTypedTag}
            onToggleTag={toggleTag}
            onToggleDraftTag={toggleDraftTag}
          />
        </PopoverContent>
      </Popover>

      <SelectedTagBadges
        selectedTags={selection.selectedTags}
        activeDraftNames={selection.activeDraftNames}
        disabled={disabled}
        onToggleTag={toggleTag}
        onToggleDraftTag={toggleDraftTag}
      />
    </div>
  )
}
