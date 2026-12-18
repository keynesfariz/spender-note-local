"use client"

import { FolderKanbanIcon, PlusIcon, TagIcon } from "lucide-react"
import type { MouseEvent, RefObject } from "react"

import { PageLayout } from "@/components/PageLayout"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { TaxonomyOperationDialog } from "./taxonomy-operation-dialog"
import { useCategoriesTagsController } from "./use-categories-tags-controller"
import { CategoriesTabSection, TagsTabSection } from "./taxonomy-sections"

function TaxonomyHeaderAction({
  isCategoriesTab,
  newCategoryButton,
  newTagButton,
  onCreateCategory,
  onCreateTag,
}: {
  isCategoriesTab: boolean
  newCategoryButton: RefObject<HTMLButtonElement | null>
  newTagButton: RefObject<HTMLButtonElement | null>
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
  const controller = useCategoriesTagsController()
  const { tab, queries, selection, actions, refs } = controller
  const categories = queries.categories
  const tags = queries.tags

  return (
    <PageLayout
      title="Categories & Tags"
      subtitle="Manage transaction categories used by AI classification and manual
            tags for custom filtering."
      actions={
        <TaxonomyHeaderAction
          isCategoriesTab={tab === "categories"}
          newCategoryButton={refs.newCategoryButton}
          newTagButton={refs.newTagButton}
          onCreateCategory={actions.openCreateCategory}
          onCreateTag={actions.openCreateTag}
        />
      }
    >
      <Tabs
        className="gap-4"
        value={tab}
        onValueChange={actions.handleTabChange}
      >
        <TaxonomyTabsList
          categoriesLoading={categories.isLoading}
          categoriesCount={categories.items.length}
          tagsLoading={tags.isLoading}
          tagsCount={tags.items.length}
        />
        <TabsContent value="categories">
          <CategoriesTabSection
            {...controller.sharedSectionProps}
            isLoading={categories.isLoading}
            isError={categories.isError}
            error={categories.error}
            items={categories.items}
            selectedIds={selection.categoryIds}
            onSelectedIdsChange={selection.setCategoryIds}
            onEdit={actions.openCategoryForm}
            onDelete={actions.openDeleteCategory}
            onOpenBulkDelete={actions.openBulkDeleteCategories}
          />
        </TabsContent>
        <TabsContent value="tags">
          <TagsTabSection
            {...controller.sharedSectionProps}
            isLoading={tags.isLoading}
            isError={tags.isError}
            error={tags.error}
            items={tags.items}
            selectedIds={selection.tagIds}
            onSelectedIdsChange={selection.setTagIds}
            onEdit={actions.openTagForm}
            onDelete={actions.openDeleteTag}
            onOpenBulkDelete={actions.openBulkDeleteTags}
            onCreateTag={actions.openCreateTag}
          />
        </TabsContent>
      </Tabs>

      <TaxonomyOperationDialog
        operation={controller.operation}
        {...controller.operationDialog}
      />
    </PageLayout>
  )
}
