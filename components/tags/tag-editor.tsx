import { useMutation } from "@tanstack/react-query"
import { useId, useRef, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { createTagApi, updateTagApi } from "@/lib/api/tags"
import { getErrorMessage } from "@/lib/errors"
import { type TagSummary } from "@/lib/api/types.generated"
import {
  finalFocusFor,
  usePendingGuardedClose,
  type EditorFocus,
  useTaxonomyInvalidation,
} from "../categories/taxonomy-ui"

const TAG_EDITOR_COPY = {
  edit: {
    title: "Rename tag",
    description:
      "Renaming updates this tag across all transactions using it.",
    submit: "Save changes",
  },
  create: {
    title: "New tag",
    description:
      "Create a manual tag to group transactions across categories.",
    submit: "Create tag",
  },
} as const

function useSaveTagMutation(
  editingTag: TagSummary | null,
  tagName: string,
  onSaved: () => void
) {
  const invalidate = useTaxonomyInvalidation("tags")
  return useMutation({
    mutationFn: async () => {
      const name = tagName.trim()
      if (!name) throw new Error("Tag name is required.")
      return editingTag
        ? updateTagApi({ id: editingTag.id, name })
        : createTagApi({ name })
    },
    onSuccess: async () => {
      await invalidate()
      onSaved()
    },
  })
}

export function TagEditor({
  tag: editingTag,
  focus,
}: { tag: TagSummary | null } & { focus: EditorFocus }) {
  const tagFormId = useId()
  const tagNameInput = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(true)
  const [tagName, setTagName] = useState(editingTag?.name ?? "")
  const saveTagMutation = useSaveTagMutation(editingTag, tagName, () =>
    setOpen(false)
  )
  const copy = editingTag ? TAG_EDITOR_COPY.edit : TAG_EDITOR_COPY.create
  const tagFormError = saveTagMutation.error
  const handleOpenChange = usePendingGuardedClose(
    saveTagMutation.isPending,
    setOpen
  )

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        initialFocus={tagNameInput}
        finalFocus={() => finalFocusFor(focus)}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (!saveTagMutation.isPending) saveTagMutation.mutate()
          }}
          className="space-y-4"
        >
          <DialogHeader>
            <DialogTitle>{copy.title}</DialogTitle>
            <DialogDescription>{copy.description}</DialogDescription>
          </DialogHeader>

          {tagFormError ? (
            <Alert variant="destructive">
              <AlertDescription>
                {getErrorMessage(tagFormError, "Failed to save tag.")}
              </AlertDescription>
            </Alert>
          ) : null}

          <Field>
            <FieldLabel htmlFor={`${tagFormId}-name`}>Tag name</FieldLabel>
            <Input
              ref={tagNameInput}
              id={`${tagFormId}-name`}
              value={tagName}
              onChange={(e) => setTagName(e.target.value)}
              placeholder="e.g. Reimbursable"
            />
          </Field>

          <DialogFooter>
            <DialogClose
              render={<Button type="button" variant="outline" />}
              disabled={saveTagMutation.isPending}
            >
              Cancel
            </DialogClose>
            <Button type="submit" disabled={saveTagMutation.isPending}>
              {saveTagMutation.isPending ? "Saving…" : copy.submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

