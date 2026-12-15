"use client"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { DialogClose, DialogFooter } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { type SelectOption } from "@/lib/categories"
import { DEFAULT_CATEGORY } from "@/lib/categories"
import { getErrorMessage } from "@/lib/errors"

export function DeleteDialogError({
  error,
  fallback,
}: {
  error: unknown
  fallback: string
}) {
  if (!error) return null
  return (
    <Alert variant="destructive">
      <AlertDescription>{getErrorMessage(error, fallback)}</AlertDescription>
    </Alert>
  )
}

export function DeleteDialogFooter({
  isPending,
  confirmDisabled,
  confirmLabel,
  onConfirm,
}: {
  isPending: boolean
  confirmDisabled: boolean
  confirmLabel: string
  onConfirm: () => void
}) {
  return (
    <DialogFooter>
      <DialogClose
        render={<Button type="button" variant="outline" />}
        disabled={isPending}
      >
        Cancel
      </DialogClose>
      <Button
        type="button"
        variant="destructive"
        disabled={confirmDisabled}
        onClick={onConfirm}
      >
        {confirmLabel}
      </Button>
    </DialogFooter>
  )
}

export function ReplacementCategorySelect({
  options,
  value,
  onValueChange,
  disabled,
}: {
  options: readonly SelectOption[]
  value: string
  onValueChange: (value: string) => void
  disabled?: boolean
}) {
  return (
    <Field>
      <FieldLabel>Replacement category</FieldLabel>
      <Select
        items={options}
        value={value}
        onValueChange={(nextValue) =>
          onValueChange(nextValue ?? DEFAULT_CATEGORY)
        }
        disabled={disabled}
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}
