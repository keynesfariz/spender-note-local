"use client"

import { Field, FieldLabel } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

import type { SelectOption } from "@/lib/categories"

export type { SelectOption } from "@/lib/categories"

export function SettingsSelectField({
  label,
  ariaLabel,
  items,
  value,
  placeholder,
  disabled,
  onValueChange,
}: {
  label: string
  ariaLabel?: string
  items: readonly SelectOption[]
  value: string | null
  placeholder?: string
  disabled?: boolean
  onValueChange: (value: string | null) => void
}) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Select
        items={items}
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
      >
        <SelectTrigger className="w-full" aria-label={ariaLabel ?? label}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}
