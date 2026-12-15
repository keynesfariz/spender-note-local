import { IconTooltip } from "@/components/icon-tooltip"
import { useMutation } from "@tanstack/react-query"
import { useId, useMemo, useRef, useState } from "react"
import { CreateFormDrawer } from "@/components/detail-drawer-content"
import { DynamicIcon } from "@/components/dynamic-icon"
import { PaginationControls } from "@/components/pagination-controls"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { createCategoryApi, updateCategoryApi } from "@/lib/api/categories"
import { getErrorMessage } from "@/lib/errors"
import { type CategorySummary } from "@/lib/api/types.generated"
import {
  resolveCategoryIconName,
  searchCategoryIcons,
} from "@/lib/category-icons"
import {
  finalFocusFor,
  usePendingGuardedClose,
  type EditorFocus,
  useTaxonomyInvalidation,
} from "./taxonomy-ui"
import { cn } from "@/lib/utils"

const ICONS_PER_PAGE = 48

function CategoryIconPicker({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const [iconSearch, setIconSearch] = useState("")
  const [iconPage, setIconPage] = useState(1)
  const iconGrid = useRef<HTMLDivElement>(null)
  const matchingIcons = useMemo(
    () => searchCategoryIcons(iconSearch),
    [iconSearch]
  )
  const iconTotalPages = Math.ceil(matchingIcons.length / ICONS_PER_PAGE)
  const visibleIcons = matchingIcons.slice(
    (iconPage - 1) * ICONS_PER_PAGE,
    iconPage * ICONS_PER_PAGE
  )
  const selectedIcon = resolveCategoryIconName(value)

  function changeIconPage(page: number) {
    setIconPage(page)
    if (iconGrid.current) iconGrid.current.scrollTop = 0
  }

  return (
    <Field>
      <div className="flex items-center justify-between">
        <FieldLabel>Icon</FieldLabel>
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <DynamicIcon name={value} className="size-3.5" />
          {value}
        </span>
      </div>
      <Input
        type="search"
        aria-label="Search icons"
        placeholder="Search icons"
        value={iconSearch}
        onChange={(e) => {
          setIconSearch(e.target.value)
          changeIconPage(1)
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault()
          }
        }}
      />
      {visibleIcons.length > 0 ? (
        <div
          ref={iconGrid}
          className="grid max-h-72 grid-cols-6 gap-1.5 overflow-y-auto rounded-md border p-2 sm:grid-cols-8"
          role="radiogroup"
          aria-label="Category icon"
        >
          {visibleIcons.map((name) => {
            const label = name.replaceAll("-", " ")
            const checked = selectedIcon === name
            return (
              <IconTooltip key={name} label={label}>
                <label
                  className={cn(
                    "relative flex h-9 cursor-pointer items-center justify-center rounded-md border transition-colors focus-within:ring-2 focus-within:ring-ring",
                    checked
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <input
                    type="radio"
                    name="category-icon"
                    value={name}
                    checked={checked}
                    onChange={() => onChange(name)}
                    aria-label={label}
                    className="sr-only"
                  />
                  <DynamicIcon name={name} />
                </label>
              </IconTooltip>
            )
          })}
        </div>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          No icons match your search.
        </p>
      )}
      {iconTotalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <PaginationControls
            page={iconPage}
            totalPages={iconTotalPages}
            isLoading={false}
            onPageChange={changeIconPage}
          />
        </div>
      )}
    </Field>
  )
}

const CATEGORY_EDITOR_COPY = {
  edit: {
    title: "Edit category",
    description:
      "Renaming updates existing transactions and email extractions using this category.",
    submit: "Save changes",
  },
  create: {
    title: "New category",
    description:
      "Create a category for organizing and auto-classifying expenses.",
    submit: "Create category",
  },
} as const

function useSaveCategoryMutation(
  editingCategory: CategorySummary | null,
  catName: string,
  catIcon: string,
  onSaved: () => void
) {
  const invalidate = useTaxonomyInvalidation("categories")
  return useMutation({
    mutationFn: async () => {
      const name = catName.trim()
      if (!name) throw new Error("Category name is required.")
      if (editingCategory) {
        return updateCategoryApi({
          id: editingCategory.id,
          name,
          icon: catIcon === editingCategory.icon ? undefined : catIcon,
        })
      }
      return createCategoryApi({ name, icon: catIcon })
    },
    onSuccess: async () => {
      await invalidate()
      onSaved()
    },
  })
}

function getCategoryEditorDefaults(category: CategorySummary | null) {
  return {
    name: category?.name ?? "",
    icon: category?.icon || "Tag",
    copy: category ? CATEGORY_EDITOR_COPY.edit : CATEGORY_EDITOR_COPY.create,
  }
}

function CategoryFormErrorAlert({ error }: { error: unknown }) {
  if (!error) return null
  return (
    <Alert variant="destructive">
      <AlertDescription>
        {getErrorMessage(error, "Failed to save category.")}
      </AlertDescription>
    </Alert>
  )
}

export function CategoryEditor({
  category: editingCategory,
  focus,
}: { category: CategorySummary | null } & { focus: EditorFocus }) {
  const categoryFormId = useId()
  const categoryNameInput = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(true)
  const defaults = getCategoryEditorDefaults(editingCategory)
  const [catName, setCatName] = useState(defaults.name)
  const [catIcon, setCatIcon] = useState(defaults.icon)
  const saveCategoryMutation = useSaveCategoryMutation(
    editingCategory,
    catName,
    catIcon,
    () => setOpen(false)
  )
  const handleOpenChange = usePendingGuardedClose(
    saveCategoryMutation.isPending,
    setOpen
  )

  return (
    <CreateFormDrawer
      open={open}
      onOpenChange={handleOpenChange}
      cancelDisabled={saveCategoryMutation.isPending}
      title={defaults.copy.title}
      description={defaults.copy.description}
      formId={categoryFormId}
      onSubmit={(event) => {
        event.preventDefault()
        if (!saveCategoryMutation.isPending) saveCategoryMutation.mutate()
      }}
      submitLabel={
        saveCategoryMutation.isPending ? "Saving…" : defaults.copy.submit
      }
      submitDisabled={saveCategoryMutation.isPending}
      initialFocus={categoryNameInput}
      finalFocus={() => finalFocusFor(focus)}
    >
      <CategoryFormErrorAlert error={saveCategoryMutation.error} />

      <Field>
        <FieldLabel htmlFor={`${categoryFormId}-name`}>Name</FieldLabel>
        <Input
          ref={categoryNameInput}
          id={`${categoryFormId}-name`}
          value={catName}
          onChange={(e) => setCatName(e.target.value)}
          placeholder="e.g. Subscriptions"
        />
      </Field>

      <CategoryIconPicker value={catIcon} onChange={setCatIcon} />
    </CreateFormDrawer>
  )
}

