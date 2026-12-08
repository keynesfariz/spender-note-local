"use client"

import type { Dispatch, SetStateAction, SubmitEvent } from "react"

import { DatePicker } from "@/components/date-picker"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { SettingsSelectField, type SelectOption } from "./settings-select-field"

export const NO_DEFAULT_ACCOUNT = "__none__"

const SENDER_ROLE_OPTIONS = [
  { value: "auto", label: "Auto-detect role" },
  { value: "card_charge", label: "Card charge alert" },
  { value: "receipt", label: "Merchant receipt" },
] as const

export type NewSenderDraft = {
  email: string
  role: "auto" | "card_charge" | "receipt"
  accountId: string
  backfill: string
}

export const INITIAL_NEW_SENDER: NewSenderDraft = {
  email: "",
  role: "auto",
  accountId: NO_DEFAULT_ACCOUNT,
  backfill: "",
}

export function AddSenderForm({
  newSender,
  setNewSender,
  defaultAccountItems,
  isPending,
  onSubmit,
}: {
  newSender: NewSenderDraft
  setNewSender: Dispatch<SetStateAction<NewSenderDraft>>
  defaultAccountItems: readonly SelectOption[]
  isPending: boolean
  onSubmit: (e: SubmitEvent<HTMLFormElement>) => void
}) {
  return (
    <form
      onSubmit={onSubmit}
      className="grid gap-3 rounded-lg border p-4 sm:grid-cols-5"
    >
      <Field className="sm:col-span-2">
        <FieldLabel>Sender email</FieldLabel>
        <Input
          type="email"
          required
          placeholder="alerts@bank.com"
          value={newSender.email}
          onChange={(e) =>
            setNewSender((prev) => ({ ...prev, email: e.target.value }))
          }
        />
      </Field>

      <SettingsSelectField
        label="Sender role"
        items={SENDER_ROLE_OPTIONS}
        value={newSender.role}
        onValueChange={(v) => {
          if (v === "auto" || v === "card_charge" || v === "receipt") {
            setNewSender((prev) => ({ ...prev, role: v }))
          }
        }}
      />

      <SettingsSelectField
        label="Default account"
        items={defaultAccountItems}
        value={newSender.accountId}
        onValueChange={(v) =>
          setNewSender((prev) => ({
            ...prev,
            accountId: v ?? NO_DEFAULT_ACCOUNT,
          }))
        }
      />

      <div className="flex items-end gap-2">
        <Field className="min-w-0 flex-1">
          <FieldLabel>Backfill start date</FieldLabel>
          <DatePicker
            value={newSender.backfill}
            onChange={(backfill) =>
              setNewSender((prev) => ({ ...prev, backfill }))
            }
            placeholder="Optional"
            clearable
            ariaLabel="Backfill start date"
          />
        </Field>
        <Button type="submit" disabled={isPending}>
          Add
        </Button>
      </div>
    </form>
  )
}
