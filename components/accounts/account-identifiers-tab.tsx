"use client"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { AccountFormError, IdentifierDraft } from "@/lib/account-form"

import {
  AccountFieldError,
  getInvalidFieldProps,
} from "./account-form-field-error"

interface AccountIdentifiersTabProps {
  formId: string
  identifiers: IdentifierDraft[]
  formError: AccountFormError | null
  onAddIdentifier: () => void
  onUpdateIdentifier: (key: string, value: string) => void
  onRemoveIdentifier: (key: string) => void
}

export function AccountIdentifiersTab({
  formId,
  identifiers,
  formError,
  onAddIdentifier,
  onUpdateIdentifier,
  onRemoveIdentifier,
}: AccountIdentifiersTabProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">
          Identifiers (optional)
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onAddIdentifier}
        >
          Add identifier
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Add card last-4 digits, bank account numbers, or wallet aliases that
        appear on emails.
      </p>
      {identifiers.map((row) => {
        const valueId = `${formId}-identifier-${row.key}`

        return (
          <div key={row.key} className="space-y-2">
            <div className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:border-0 sm:p-0">
              <label className="sr-only" htmlFor={valueId}>
                Identifier value
              </label>
              <Input
                id={valueId}
                type="text"
                value={row.value}
                onChange={(e) => onUpdateIdentifier(row.key, e.target.value)}
                placeholder="e.g. 1234 or GoPay Coins"
                className="sm:flex-1"
                {...getInvalidFieldProps(formError, valueId)}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="self-start sm:self-auto"
                onClick={() => onRemoveIdentifier(row.key)}
              >
                Remove
              </Button>
            </div>
            <AccountFieldError formError={formError} fieldId={valueId} />
          </div>
        )
      })}
    </div>
  )
}
