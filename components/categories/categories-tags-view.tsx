"use client"

import { useQuery } from "@tanstack/react-query"
import { FolderKanbanIcon, PlusIcon, TagIcon } from "lucide-react"
import { parseAsStringLiteral, useQueryState } from "nuqs"
import { useCallback, useRef, useState, type MouseEvent } from "react"

import { PageLayout } from "@/components/PageLayout"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { categoriesQuery } from "@/lib/api/categories"
import { tagsQuery } from "@/lib/api/tags"
import {
  type CategorySummary,
  type TagSummary,
} from "@/lib/api/types.generated"
import { getErrorMessage } from "./taxonomy-ui"
import { CategoryEditor, DeleteCategoryDialog } from "./category-editor"
import { TagEditor, DeleteTagDialog } from "../tags/tag-editor"
import { CategoryRows } from "./category-rows"
import { TagRows } from "../tags/tag-rows"

const EMPTY_CATEGORIES: CategorySummary[] = []
const EMPTY_TAGS: TagSummary[] = []

const TAB_VALUES = ["categories", "tags"] as const

type TaxonomyOperation =
  | {
      kind: "edit-category"
      item: CategorySummary | null
      trigger: HTMLButtonElement
    }
  | { kind: "edit-tag"; item: TagSummary | null; trigger: HTMLButtonElement }
  | { kind: "delete-category"; item: CategorySummary }
  | { kind: "delete-tag"; item: TagSummary }

function TaxonomyListSkeleton({ count }: { count: number }) {
  return (
    <div className="space-y-2 p-6">
      {Array.from({ length: count }).map((_, idx) => (
        <Skeleton key={idx} className="h-12 w-full" />
      ))}
    </div>
  )
}

function TaxonomyListError({
  error,
  fallback,
}: {
  error: unknown
  fallback: string
}) {
  return (
    <div className="p-6">
      <Alert variant="destructive">
        <AlertDescription>{getErrorMessage(error, fallback)}</AlertDescription>
      </Alert>
    </div>
  )
}

function TaxonomyOperationDialog({
  operation,
  categories,
  newCategoryButton,
  newTagButton,
}: {
  operation: (TaxonomyOperation & { key: number }) | null
  categories: CategorySummary[]
  newCategoryButton: React.RefObject<HTMLButtonElement | null>
  newTagButton: React.RefObject<HTMLButtonElement | null>
}) {
  if (!operation) return null

  switch (operation.kind) {
    case "edit-category":
      return (
        <CategoryEditor
          key={operation.key}
          category={operation.item}
          trigger={operation.trigger}
          fallback={newCategoryButton}
        />
      )
    case "edit-tag":
      return (
        <TagEditor
          key={operation.key}
          tag={operation.item}
          trigger={operation.trigger}
          fallback={newTagButton}
        />
      )
    case "delete-category":
      return (
        <DeleteCategoryDialog
          key={operation.key}
          category={operation.item}
          categories={categories}
        />
      )
    case "delete-tag":
      return <DeleteTagDialog key={operation.key} tag={operation.item} />
  }
}

function CategoriesTabCard({
  isLoading,
  isError,
  error,
  categories,
  onEdit,
  onDelete,
}: {
  isLoading: boolean
  isError: boolean
  error: unknown
  categories: CategorySummary[]
  onEdit: (item: CategorySummary | null, trigger: HTMLButtonElement) => void
  onDelete: (item: CategorySummary) => void
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Categories</CardTitle>
        <CardDescription>
          Each transaction belongs to one category. Deleting a category
          reassigns its transactions to a replacement category.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {isLoading ? (
          <TaxonomyListSkeleton count={5} />
        ) : isError ? (
          <TaxonomyListError
            error={error}
            fallback="Unable to load categories."
          />
        ) : categories.length === 0 ? (
          <div className="p-6 text-sm text-muted-foreground">
            No categories found.
          </div>
        ) : (
          <CategoryRows
            items={categories}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        )}
      </CardContent>
    </Card>
  )
}

function TagsTabCard({
  isLoading,
  isError,
  error,
  tags,
  onCreateTag,
  onEdit,
  onDelete,
}: {
  isLoading: boolean
  isError: boolean
  error: unknown
  tags: TagSummary[]
  onCreateTag: (event: MouseEvent<HTMLButtonElement>) => void
  onEdit: (item: TagSummary | null, trigger: HTMLButtonElement) => void
  onDelete: (item: TagSummary) => void
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tags</CardTitle>
        <CardDescription>
          Tags are manual labels you can attach across multiple transactions for
          flexible tracking.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {isLoading ? (
          <TaxonomyListSkeleton count={4} />
        ) : isError ? (
          <TaxonomyListError error={error} fallback="Unable to load tags." />
        ) : tags.length === 0 ? (
          <div className="border-t border-border px-6 py-10 text-center">
            <p className="text-sm font-medium text-foreground">No tags yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Create a tag here or add one inline while creating or editing a
              transaction.
            </p>
            <Button
              type="button"
              size="sm"
              className="mt-4"
              aria-haspopup="dialog"
              onClick={onCreateTag}
            >
              <PlusIcon className="mr-1.5 size-4" />
              New tag
            </Button>
          </div>
        ) : (
          <TagRows items={tags} onEdit={onEdit} onDelete={onDelete} />
        )}
      </CardContent>
    </Card>
  )
}

function TaxonomyHeaderAction({
  isCategoriesTab,
  newCategoryButton,
  newTagButton,
  onCreateCategory,
  onCreateTag,
}: {
  isCategoriesTab: boolean
  newCategoryButton: React.RefObject<HTMLButtonElement | null>
  newTagButton: React.RefObject<HTMLButtonElement | null>
  onCreateCategory: (event: MouseEvent<HTMLButtonElement>) => void
  onCreateTag: (event: MouseEvent<HTMLButtonElement>) => void
}) {
  return (
    <Button
      ref={isCategoriesTab ? newCategoryButton : newTagButton}
      type="button"
      size="sm"
      aria-haspopup="dialog"
      onClick={isCategoriesTab ? onCreateCategory : onCreateTag}
    >
      <PlusIcon className="mr-1.5 size-4" />
      {isCategoriesTab ? "New category" : "New tag"}
    </Button>
  )
}

function TaxonomyTabsList({
  categoriesLoading,
  categoriesCount,
  tagsLoading,
  tagsCount,
}: {
  categoriesLoading: boolean
  categoriesCount: number
  tagsLoading: boolean
  tagsCount: number
}) {
  return (
    <TabsList
      variant="line"
      className="max-w-full overflow-x-auto pb-1.5"
      aria-label="Categories and Tags sections"
    >
      <TabsTrigger value="categories">
        <FolderKanbanIcon className="size-4" />
        Categories
        <Badge variant="secondary" className="text-xs">
          {categoriesLoading ? "…" : categoriesCount}
        </Badge>
      </TabsTrigger>
      <TabsTrigger value="tags">
        <TagIcon className="size-4" />
        Tags
        <Badge variant="secondary" className="text-xs">
          {tagsLoading ? "…" : tagsCount}
        </Badge>
      </TabsTrigger>
    </TabsList>
  )
}

export function CategoriesTagsView() {
  const [tab, setTab] = useQueryState(
    "tab",
    parseAsStringLiteral(TAB_VALUES).withDefault("categories")
  )

  const catQuery = useQuery(categoriesQuery())
  const tagQuery = useQuery(tagsQuery())

  const categories = catQuery.data ?? EMPTY_CATEGORIES
  const tags = tagQuery.data ?? EMPTY_TAGS

  const newCategoryButton = useRef<HTMLButtonElement>(null)
  const newTagButton = useRef<HTMLButtonElement>(null)
  const [operation, setOperation] = useState<
    (TaxonomyOperation & { key: number }) | null
  >(null)
  const openOperation = useCallback((next: TaxonomyOperation) => {
    setOperation((previous) => ({ ...next, key: (previous?.key ?? 0) + 1 }))
  }, [])
  const openCategoryForm = useCallback(
    (item: CategorySummary | null, trigger: HTMLButtonElement) =>
      openOperation({ kind: "edit-category", item, trigger }),
    [openOperation]
  )
  const openTagForm = useCallback(
    (item: TagSummary | null, trigger: HTMLButtonElement) =>
      openOperation({ kind: "edit-tag", item, trigger }),
    [openOperation]
  )
  const openDeleteCategory = useCallback(
    (item: CategorySummary) => openOperation({ kind: "delete-category", item }),
    [openOperation]
  )
  const openDeleteTag = useCallback(
    (item: TagSummary) => openOperation({ kind: "delete-tag", item }),
    [openOperation]
  )
  const openCreateCategory = (event: MouseEvent<HTMLButtonElement>) =>
    openCategoryForm(null, event.currentTarget)
  const openCreateTag = (event: MouseEvent<HTMLButtonElement>) =>
    openTagForm(null, event.currentTarget)

  return (
    <PageLayout
      title="Categories & Tags"
      subtitle="Manage transaction categories used by AI classification and manual
            tags for custom filtering."
      actions={
        <TaxonomyHeaderAction
          isCategoriesTab={tab === "categories"}
          newCategoryButton={newCategoryButton}
          newTagButton={newTagButton}
          onCreateCategory={openCreateCategory}
          onCreateTag={openCreateTag}
        />
      }
    >
      <Tabs
        className="gap-4"
        value={tab}
        onValueChange={(value) => {
          if (value === "categories" || value === "tags") void setTab(value)
        }}
      >
        <TaxonomyTabsList
          categoriesLoading={catQuery.isLoading}
          categoriesCount={categories.length}
          tagsLoading={tagQuery.isLoading}
          tagsCount={tags.length}
        />
        <TabsContent value="categories">
          <CategoriesTabCard
            isLoading={catQuery.isLoading}
            isError={catQuery.isError}
            error={catQuery.error}
            categories={categories}
            onEdit={openCategoryForm}
            onDelete={openDeleteCategory}
          />
        </TabsContent>
        <TabsContent value="tags">
          <TagsTabCard
            isLoading={tagQuery.isLoading}
            isError={tagQuery.isError}
            error={tagQuery.error}
            tags={tags}
            onCreateTag={openCreateTag}
            onEdit={openTagForm}
            onDelete={openDeleteTag}
          />
        </TabsContent>
      </Tabs>

      <TaxonomyOperationDialog
        operation={operation}
        categories={categories}
        newCategoryButton={newCategoryButton}
        newTagButton={newTagButton}
      />
    </PageLayout>
  )
}
