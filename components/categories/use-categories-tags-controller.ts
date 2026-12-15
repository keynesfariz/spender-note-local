"use client"

import { useQuery } from "@tanstack/react-query"
import { parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MouseEvent,
  type SetStateAction,
} from "react"

import { categoriesQuery } from "@/lib/api/categories"
import { tagsQuery } from "@/lib/api/tags"
import {
  type CategorySummary,
  type TagSummary,
} from "@/lib/api/types.generated"
import {
  applyScopedSelection,
  pruneSelectionState,
  resolveTaxonomyTabChange,
  selectIdsForTab,
  type TaxonomySelectionState,
  type TaxonomyTab,
  type TaxonomyUsageFilter,
} from "@/lib/taxonomy-list"

import {
  type KeyedOperation,
  type OperationDialogProps,
  type TaxonomyOperation,
} from "./taxonomy-operation-dialog"

const EMPTY_CATEGORIES: CategorySummary[] = []
const EMPTY_TAGS: TagSummary[] = []

const TAB_VALUES = ["categories", "tags"] as const
const USAGE_VALUES = ["all", "used", "unused"] as const

function useTaxonomyUrlState() {
  const [urlState, setUrlState] = useQueryStates({
    tab: parseAsStringLiteral(TAB_VALUES).withDefault("categories"),
    q: parseAsString.withDefault(""),
    usage: parseAsStringLiteral(USAGE_VALUES).withDefault("all"),
  })

  const handleSearchChange = useCallback(
    (value: string) => {
      void setUrlState({ q: value })
    },
    [setUrlState]
  )
  const handleUsageChange = useCallback(
    (value: TaxonomyUsageFilter) => {
      void setUrlState({ usage: value })
    },
    [setUrlState]
  )
  const handleClearFilters = useCallback(() => {
    void setUrlState({ q: "", usage: "all" })
  }, [setUrlState])

  return {
    tab: urlState.tab,
    q: urlState.q,
    usage: urlState.usage,
    setUrlState,
    handleSearchChange,
    handleUsageChange,
    handleClearFilters,
  }
}

function useTaxonomyQueries() {
  const catQuery = useQuery(categoriesQuery())
  const tagQuery = useQuery(tagsQuery())
  return {
    catQuery,
    tagQuery,
    categories: catQuery.data ?? EMPTY_CATEGORIES,
    tags: tagQuery.data ?? EMPTY_TAGS,
  }
}

function useTaxonomySelectionState() {
  const lastClickedIdRef = useRef<string | null>(null)
  const [selection, setSelection] = useState<TaxonomySelectionState>({
    tab: "categories",
    ids: [],
  })

  const setCategorySelectedIds = useCallback<Dispatch<SetStateAction<string[]>>>(
    (update) => {
      setSelection((previous) =>
        applyScopedSelection(previous, "categories", update)
      )
    },
    []
  )
  const setTagSelectedIds = useCallback<Dispatch<SetStateAction<string[]>>>(
    (update) => {
      setSelection((previous) =>
        applyScopedSelection(previous, "tags", update)
      )
    },
    []
  )

  const handleCategoryDeleted = useCallback((id: string) => {
    setSelection((previous) => pruneSelectionState(previous, "categories", id))
    lastClickedIdRef.current = null
  }, [])
  const handleTagDeleted = useCallback((id: string) => {
    setSelection((previous) => pruneSelectionState(previous, "tags", id))
    lastClickedIdRef.current = null
  }, [])
  const handleBulkCategoriesCompleted = useCallback(() => {
    setCategorySelectedIds([])
    lastClickedIdRef.current = null
  }, [setCategorySelectedIds])
  const handleBulkTagsCompleted = useCallback(() => {
    setTagSelectedIds([])
    lastClickedIdRef.current = null
  }, [setTagSelectedIds])

  function selectTab(tab: TaxonomyTab) {
    setSelection({ tab, ids: [] })
    lastClickedIdRef.current = null
  }

  return {
    lastClickedIdRef,
    categorySelectedIds: selectIdsForTab(selection, "categories"),
    tagSelectedIds: selectIdsForTab(selection, "tags"),
    setCategorySelectedIds,
    setTagSelectedIds,
    handleCategoryDeleted,
    handleTagDeleted,
    handleBulkCategoriesCompleted,
    handleBulkTagsCompleted,
    selectTab,
  }
}

function useTaxonomyOperations() {
  const newCategoryButton = useRef<HTMLButtonElement>(null)
  const newTagButton = useRef<HTMLButtonElement>(null)
  const bulkDeleteButtonRef = useRef<HTMLButtonElement>(null)
  const [operation, setOperation] = useState<KeyedOperation | null>(null)

  const openOperation = useCallback((next: TaxonomyOperation) => {
    setOperation((previous) => ({ ...next, key: (previous?.key ?? 0) + 1 }))
  }, [])

  const openCategoryForm = useCallback(
    (item: CategorySummary | null, trigger: HTMLButtonElement | null) =>
      openOperation({ kind: "edit-category", item, trigger }),
    [openOperation]
  )
  const openTagForm = useCallback(
    (item: TagSummary | null, trigger: HTMLButtonElement | null) =>
      openOperation({ kind: "edit-tag", item, trigger }),
    [openOperation]
  )
  const openDeleteCategory = useCallback(
    (item: CategorySummary, trigger: HTMLButtonElement | null) =>
      openOperation({ kind: "delete-category", item, trigger }),
    [openOperation]
  )
  const openDeleteTag = useCallback(
    (item: TagSummary, trigger: HTMLButtonElement | null) =>
      openOperation({ kind: "delete-tag", item, trigger }),
    [openOperation]
  )
  const openBulkDeleteCategories = useCallback(
    (ids: readonly string[]) =>
      openOperation({
        kind: "bulk-delete-categories",
        selectedIds: [...ids],
        trigger: bulkDeleteButtonRef.current,
      }),
    [openOperation]
  )
  const openBulkDeleteTags = useCallback(
    (ids: readonly string[]) =>
      openOperation({
        kind: "bulk-delete-tags",
        selectedIds: [...ids],
        trigger: bulkDeleteButtonRef.current,
      }),
    [openOperation]
  )

  function openCreateCategory(event: MouseEvent<HTMLButtonElement>) {
    openCategoryForm(null, event.currentTarget)
  }
  function openCreateTag(event: MouseEvent<HTMLButtonElement>) {
    openTagForm(null, event.currentTarget)
  }

  return {
    newCategoryButton,
    newTagButton,
    bulkDeleteButtonRef,
    operation,
    openCategoryForm,
    openTagForm,
    openDeleteCategory,
    openDeleteTag,
    openBulkDeleteCategories,
    openBulkDeleteTags,
    openCreateCategory,
    openCreateTag,
  }
}

export function useCategoriesTagsController() {
  const url = useTaxonomyUrlState()
  const queries = useTaxonomyQueries()
  const selection = useTaxonomySelectionState()
  const ops = useTaxonomyOperations()
  const selectAllRef = useRef<HTMLButtonElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  function handleTabChange(value: string) {
    const change = resolveTaxonomyTabChange(url.tab, value)
    if (!change) return
    void url.setUrlState(change)
    selection.selectTab(change.tab)
  }

  const previousTabRef = useRef(url.tab)
  const selectTab = selection.selectTab
  useEffect(() => {
    if (previousTabRef.current === url.tab) return
    previousTabRef.current = url.tab
    selectTab(url.tab)
  }, [selectTab, url.tab])

  const operationDialogProps: OperationDialogProps = useMemo(
    () => ({
      categories: queries.categories,
      tags: queries.tags,
      fallbacks: {
        category: ops.newCategoryButton,
        tag: ops.newTagButton,
      },
      onCategoryDeleted: selection.handleCategoryDeleted,
      onTagDeleted: selection.handleTagDeleted,
      onBulkCategoriesCompleted: selection.handleBulkCategoriesCompleted,
      onBulkTagsCompleted: selection.handleBulkTagsCompleted,
    }),
    [
      ops.newCategoryButton,
      ops.newTagButton,
      queries.categories,
      queries.tags,
      selection.handleBulkCategoriesCompleted,
      selection.handleBulkTagsCompleted,
      selection.handleCategoryDeleted,
      selection.handleTagDeleted,
    ]
  )

  const sharedSectionProps = useMemo(
    () => ({
      search: url.q,
      onSearchChange: url.handleSearchChange,
      usage: url.usage,
      onUsageChange: url.handleUsageChange,
      onClearFilters: url.handleClearFilters,
      lastClickedIdRef: selection.lastClickedIdRef,
      bulkDeleteButtonRef: ops.bulkDeleteButtonRef,
      selectAllRef,
      searchInputRef,
    }),
    [
      ops.bulkDeleteButtonRef,
      searchInputRef,
      selectAllRef,
      selection.lastClickedIdRef,
      url.handleClearFilters,
      url.handleSearchChange,
      url.handleUsageChange,
      url.q,
      url.usage,
    ]
  )

  return {
    tab: url.tab,
    queries: {
      categories: {
        items: queries.categories,
        isLoading: queries.catQuery.isLoading,
        isError: queries.catQuery.isError,
        error: queries.catQuery.error,
      },
      tags: {
        items: queries.tags,
        isLoading: queries.tagQuery.isLoading,
        isError: queries.tagQuery.isError,
        error: queries.tagQuery.error,
      },
    },
    selection: {
      categoryIds: selection.categorySelectedIds,
      tagIds: selection.tagSelectedIds,
      setCategoryIds: selection.setCategorySelectedIds,
      setTagIds: selection.setTagSelectedIds,
    },
    actions: {
      openCategoryForm: ops.openCategoryForm,
      openDeleteCategory: ops.openDeleteCategory,
      openBulkDeleteCategories: ops.openBulkDeleteCategories,
      openTagForm: ops.openTagForm,
      openDeleteTag: ops.openDeleteTag,
      openBulkDeleteTags: ops.openBulkDeleteTags,
      openCreateCategory: ops.openCreateCategory,
      openCreateTag: ops.openCreateTag,
      handleTabChange,
    },
    refs: {
      newCategoryButton: ops.newCategoryButton,
      newTagButton: ops.newTagButton,
    },
    operation: ops.operation,
    operationDialog: operationDialogProps,
    sharedSectionProps,
  }
}
