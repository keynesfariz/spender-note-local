"use client"

import { MoreHorizontalIcon, PencilIcon, Trash2Icon } from "lucide-react"
import { useRef, type KeyboardEvent, type PointerEvent } from "react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export function nextShiftCapture(
  current: boolean,
  shiftKey: boolean,
  applies: boolean
): boolean {
  return applies ? shiftKey : current
}

export function ItemSelectCheckbox({
  checked,
  ariaLabel,
  onToggle,
}: {
  checked: boolean
  ariaLabel: string
  onToggle: (checked: boolean, shiftKey: boolean) => void
}) {
  const shiftKeyRef = useRef(false)

  function handlePointerDown(event: PointerEvent<HTMLSpanElement>) {
    shiftKeyRef.current = nextShiftCapture(
      shiftKeyRef.current,
      event.shiftKey,
      true
    )
  }

  function handleKeyDown(event: KeyboardEvent<HTMLSpanElement>) {
    shiftKeyRef.current = nextShiftCapture(
      shiftKeyRef.current,
      event.shiftKey,
      event.key === " "
    )
  }

  return (
    <Checkbox
      className="after:inset-0"
      aria-label={ariaLabel}
      checked={checked}
      onPointerDown={handlePointerDown}
      onKeyDown={handleKeyDown}
      onBlur={() => {
        shiftKeyRef.current = false
      }}
      onCheckedChange={(nextChecked) => {
        onToggle(Boolean(nextChecked), shiftKeyRef.current)
        shiftKeyRef.current = false
      }}
    />
  )
}

export function TaxonomyMoreMenu({
  ariaLabel,
  editLabel,
  triggerSize,
  onEdit,
  onDelete,
}: {
  ariaLabel: string
  editLabel: string
  triggerSize: "icon-sm" | "icon-xs"
  onEdit: (trigger: HTMLButtonElement | null) => void
  onDelete: (trigger: HTMLButtonElement | null) => void
}) {
  const moreButtonRef = useRef<HTMLButtonElement | null>(null)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            ref={moreButtonRef}
            type="button"
            variant="ghost"
            size={triggerSize}
            className="shrink-0"
            aria-label={ariaLabel}
          />
        }
      >
        <MoreHorizontalIcon className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => onEdit(moreButtonRef.current)}>
          <PencilIcon className="size-4" />
          {editLabel}
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          onClick={() => onDelete(moreButtonRef.current)}
        >
          <Trash2Icon className="size-4" />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
