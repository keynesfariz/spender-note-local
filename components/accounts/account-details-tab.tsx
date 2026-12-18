"use client"

import type { RefObject } from "react"

import { AmountInput } from "@/components/amount-input"
import { DatePicker } from "@/components/date-picker"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useNumberFormat } from "@/hooks/use-number-format"
import type {
  AccountFormError,
  AccountFormFieldIds,
  AccountFormState,
} from "@/lib/account-form"
import type { AccountSummary, AccountType } from "@/lib/api/types.generated"
import { minorToFormattedInput } from "@/lib/number-format"

import {
  AccountFieldError,
  getInvalidFieldProps,
} from "./account-form-field-error"
import { ACCOUNT_TYPE_LABELS } from "./account-type-labels"

const ACCOUNT_TYPES: readonly AccountType[] = [
  "credit_card",
  "debit_card",
  "digital_wallet",
]

const ACCOUNT_TYPE_OPTIONS = ACCOUNT_TYPES.map((value) => ({
  value,
  label: ACCOUNT_TYPE_LABELS[value],
}))

function getInitialBalanceDescription(
  account: AccountSummary | null | undefined,
  isCreditCard: boolean
): string | null {
  if (account?.latest_reconciliation) {
    return "Current balance is anchored by your latest reconciliation. Use Reconcile to adjust today's balance."
  }
  if (isCreditCard) {
    return "Enter a positive amount for what you currently owe."
  }
  return null
}

interface AccountDetailsTabProps {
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

function AccountTypeField({
  type,
  typeLocked,
  onChange,
}: {
  type: AccountType
  typeLocked: boolean
  onChange: (type: AccountType) => void
}) {
  return (
    <Field>
      <FieldLabel>Account type</FieldLabel>
      <Select
        items={ACCOUNT_TYPE_OPTIONS}
        value={type}
        disabled={typeLocked}
        onValueChange={(v) => {
          if (v) onChange(v as AccountType)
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
      {typeLocked && (
        <FieldDescription>
          Account type is locked because transactions or reconciliations already
          exist.
        </FieldDescription>
      )}
    </Field>
  )
}

function StatementDayField({
  statementDayId,
  statementDay,
  formError,
  onChange,
}: {
  statementDayId: string
  statementDay: string
  formError: AccountFormError | null
  onChange: (statementDay: string) => void
}) {
  return (
    <Field>
      <FieldLabel htmlFor={statementDayId}>Statement day (optional)</FieldLabel>
      <Input
        id={statementDayId}
        type="number"
        inputMode="numeric"
        min={1}
        max={31}
        step={1}
        value={statementDay}
        onChange={(e) => onChange(e.target.value)}
        placeholder="e.g. 22"
        {...getInvalidFieldProps(formError, statementDayId)}
      />
      <AccountFieldError formError={formError} fieldId={statementDayId} />
      <FieldDescription>
        Day of the month your credit card statement closes (1–31). Shorter
        months clamp to the last day of the month.
      </FieldDescription>
    </Field>
  )
}

function InitialBalanceFields({
  balanceId,
  balanceDateId,
  effectiveCurrency,
  isCreditCard,
  required,
  initialBalance,
  initialBalanceAsOf,
  balanceDescription,
  formError,
  onPatchForm,
}: {
  balanceId: string
  balanceDateId: string
  effectiveCurrency: string
  isCreditCard: boolean
  required: boolean
  initialBalance: string
  initialBalanceAsOf: string
  balanceDescription: string | null
  formError: AccountFormError | null
  onPatchForm: (patch: Partial<AccountFormState>) => void
}) {
  const numberFormat = useNumberFormat()
  const balanceLabel = isCreditCard
    ? `Initial balance owed (${effectiveCurrency})`
    : `Initial balance (${effectiveCurrency})`

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field>
        <FieldLabel htmlFor={balanceId}>{balanceLabel}</FieldLabel>
        <AmountInput
          id={balanceId}
          required={required}
          currency={effectiveCurrency}
          allowNegative
          value={initialBalance}
          onValueChange={(value) => onPatchForm({ initialBalance: value })}
          placeholder={minorToFormattedInput(
            0,
            effectiveCurrency,
            numberFormat
          )}
          {...getInvalidFieldProps(formError, balanceId)}
        />
        <AccountFieldError formError={formError} fieldId={balanceId} />
        {balanceDescription && (
          <FieldDescription>{balanceDescription}</FieldDescription>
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
        <AccountFieldError formError={formError} fieldId={balanceDateId} />
      </Field>
    </div>
  )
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
  const effectiveCurrency = account?.currency || currency
  const isCreditCard = type === "credit_card"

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
          {...getInvalidFieldProps(formError, nameId)}
        />
        <AccountFieldError formError={formError} fieldId={nameId} />
      </Field>

      <AccountTypeField
        type={type}
        typeLocked={Boolean(account?.type_locked)}
        onChange={(nextType) => onPatchForm({ type: nextType })}
      />

      <InitialBalanceFields
        balanceId={balanceId}
        balanceDateId={balanceDateId}
        effectiveCurrency={effectiveCurrency}
        isCreditCard={isCreditCard}
        required={!account}
        initialBalance={initialBalance}
        initialBalanceAsOf={initialBalanceAsOf}
        balanceDescription={getInitialBalanceDescription(account, isCreditCard)}
        formError={formError}
        onPatchForm={onPatchForm}
      />

      {isCreditCard && (
        <StatementDayField
          statementDayId={statementDayId}
          statementDay={statementDay}
          formError={formError}
          onChange={(nextDay) => onPatchForm({ statementDay: nextDay })}
        />
      )}
    </div>
  )
}
