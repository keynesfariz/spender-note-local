"use client"

import type { RefObject } from "react"

import { ACCOUNT_TYPE_LABELS } from "./account-type-labels"
import { DatePicker } from "@/components/date-picker"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type {
  AccountFormError,
  AccountFormFieldIds,
  AccountFormState,
} from "@/lib/account-form"
import type { AccountSummary, AccountType } from "@/lib/api/types.generated"
import { minorToDecimalInput } from "@/lib/format"

const ACCOUNT_TYPES: readonly AccountType[] = [
  "credit_card",
  "debit_card",
  "digital_wallet",
]

const ACCOUNT_TYPE_OPTIONS = ACCOUNT_TYPES.map((value) => ({
  value,
  label: ACCOUNT_TYPE_LABELS[value],
}))

export interface AccountDetailsTabProps {
  account?: AccountSummary | null
  currency: string
  fieldIds: AccountFormFieldIds
  nameInput: RefObject<HTMLInputElement | null>
  name: string
  type: AccountType
  initialBalance: string
  initialBalanceAsOf: string
  statementDay: string
  formError: AccountFormError | null
  onPatchForm: (patch: Partial<AccountFormState>) => void
}

export function AccountDetailsTab({
  account,
  currency,
  fieldIds,
  nameInput,
  name,
  type,
  initialBalance,
  initialBalanceAsOf,
  statementDay,
  formError,
  onPatchForm,
}: AccountDetailsTabProps) {
  const { nameId, balanceId, balanceDateId, statementDayId } = fieldIds

  function invalidFieldProps(fieldId: string) {
    return formError?.fieldId === fieldId
      ? { "aria-invalid": true, "aria-describedby": `${fieldId}-error` }
      : undefined
  }

  function renderFieldError(fieldId: string) {
    return formError?.fieldId === fieldId ? (
      <FieldError id={`${fieldId}-error`}>{formError.message}</FieldError>
    ) : null
  }

  return (
    <div className="space-y-4">
      <Field>
        <FieldLabel htmlFor={nameId}>Account name</FieldLabel>
        <Input
          ref={nameInput}
          id={nameId}
          type="text"
          required
          value={name}
          onChange={(e) => onPatchForm({ name: e.target.value })}
          placeholder="e.g. BCA Debit or Jenius Visa"
          {...invalidFieldProps(nameId)}
        />
        {renderFieldError(nameId)}
      </Field>

      <Field>
        <FieldLabel>Account type</FieldLabel>
        <Select
          items={ACCOUNT_TYPE_OPTIONS}
          value={type}
          disabled={Boolean(account?.type_locked)}
          onValueChange={(v) => {
            if (v) onPatchForm({ type: v as AccountType })
          }}
        >
          <SelectTrigger className="w-full" aria-label="Account type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ACCOUNT_TYPE_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {account?.type_locked && (
          <FieldDescription>
            Account type is locked because transactions or reconciliations
            already exist.
          </FieldDescription>
        )}
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={balanceId}>
            {type === "credit_card"
              ? `Initial balance owed (${account?.currency || currency})`
              : `Initial balance (${account?.currency || currency})`}
          </FieldLabel>
          <Input
            id={balanceId}
            type="text"
            inputMode="decimal"
            required={!account}
            value={initialBalance}
            onChange={(e) => onPatchForm({ initialBalance: e.target.value })}
            placeholder={minorToDecimalInput(0, account?.currency || currency)}
            {...invalidFieldProps(balanceId)}
          />
          {renderFieldError(balanceId)}
          {account?.latest_reconciliation ? (
            <FieldDescription>
              Current balance is anchored by your latest reconciliation. Use
              Reconcile to adjust today&apos;s balance.
            </FieldDescription>
          ) : (
            type === "credit_card" && (
              <FieldDescription>
                Enter a positive amount for what you currently owe.
              </FieldDescription>
            )
          )}
        </Field>

        <Field>
          <FieldLabel htmlFor={balanceDateId}>As of date</FieldLabel>
          <DatePicker
            id={balanceDateId}
            value={initialBalanceAsOf}
            onChange={(value) => onPatchForm({ initialBalanceAsOf: value })}
            ariaLabel="As of date"
          />
          {renderFieldError(balanceDateId)}
        </Field>
      </div>

      {type === "credit_card" && (
        <Field>
          <FieldLabel htmlFor={statementDayId}>
            Statement day (optional)
          </FieldLabel>
          <Input
            id={statementDayId}
            type="number"
            inputMode="numeric"
            min={1}
            max={31}
            step={1}
            value={statementDay}
            onChange={(e) => onPatchForm({ statementDay: e.target.value })}
            placeholder="e.g. 22"
            {...invalidFieldProps(statementDayId)}
          />
          {renderFieldError(statementDayId)}
          <FieldDescription>
            Day of the month your credit card statement closes (1–31). Shorter
            months clamp to the last day of the month.
          </FieldDescription>
        </Field>
      )}
    </div>
  )
}
