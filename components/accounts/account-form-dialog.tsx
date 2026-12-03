"use client"

import { ACCOUNT_TYPE_LABELS } from "./account-type-labels"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type InvalidEvent,
  type RefObject,
  type SubmitEvent,
} from "react"

import { DatePicker } from "@/components/date-picker"
import { CreateFormDrawer } from "@/components/detail-drawer-content"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { createAccountApi, updateAccountApi } from "@/lib/api/accounts"
import {
  type AccountIdentifierInput,
  type AccountSummary,
  type AccountType,
} from "@/lib/api/types.generated"
import {
  dateInputToUtcIso,
  getTodayDateString,
  minorToDecimalInput,
  parseDecimalToMinorClient,
  utcToDateInputValue,
} from "@/lib/format"

interface IdentifierDraft {
  key: string
  value: string
}

type AccountTab = "details" | "identifiers"

interface AccountFormState {
  activeTab: AccountTab
  name: string
  type: AccountType
  initialBalance: string
  initialBalanceAsOf: string
  statementDay: string
  identifiers: IdentifierDraft[]
  formError: {
    message: string
    fieldId?: string
  } | null
}

function buildAccountFormState(
  account: AccountSummary | null | undefined,
  currency: string,
  timezone: string | null | undefined
): AccountFormState {
  if (account) {
    return {
      activeTab: "details",
      name: account.name,
      type: account.type,
      initialBalance:
        account.initial_balance_minor === null
          ? ""
          : minorToDecimalInput(
              account.initial_balance_minor,
              account.currency || currency
            ),
      initialBalanceAsOf: utcToDateInputValue(
        account.initial_balance_as_of_utc,
        timezone
      ),
      statementDay:
        account.statement_day !== null && account.statement_day !== undefined
          ? String(account.statement_day)
          : "",
      identifiers: (account.identifiers ?? []).map((id) => ({
        key: id.id,
        value: id.value,
      })),
      formError: null,
    }
  }
  return {
    activeTab: "details",
    name: "",
    type: "debit_card",
    initialBalance: "0",
    initialBalanceAsOf: getTodayDateString(timezone),
    statementDay: "",
    identifiers: [],
    formError: null,
  }
}

const ACCOUNT_TYPES: readonly AccountType[] = [
  "credit_card",
  "debit_card",
  "digital_wallet",
]
const ACCOUNT_TYPE_OPTIONS = ACCOUNT_TYPES.map((value) => ({
  value,
  label: ACCOUNT_TYPE_LABELS[value],
}))

export function AccountFormDialog({
  open,
  onOpenChange,
  account,
  currency,
  timezone,
  formTrigger,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  account?: AccountSummary | null
  currency: string
  timezone?: string | null
  formTrigger: RefObject<HTMLButtonElement | null>
  onSaved?: (message: string) => void
}) {
  const queryClient = useQueryClient()
  const formId = useId()
  const nameInput = useRef<HTMLInputElement>(null)
  const nameId = `${formId}-name`
  const balanceId = `${formId}-balance`
  const balanceDateId = `${formId}-balance-date`
  const statementDayId = `${formId}-statement-day`

  const [form, setForm] = useState<AccountFormState>(() =>
    buildAccountFormState(account, currency, timezone)
  )
  const {
    activeTab,
    name,
    type,
    initialBalance,
    initialBalanceAsOf,
    statementDay,
    identifiers,
    formError,
  } = form

  function patchForm(patch: Partial<AccountFormState>) {
    setForm((prev) => ({ ...prev, ...patch }))
  }

  function resetForm(
    nextAccount: AccountSummary | null | undefined,
    nextCurrency: string,
    nextTimezone: string | null | undefined
  ) {
    setForm(buildAccountFormState(nextAccount, nextCurrency, nextTimezone))
  }

  const [previous, setPrevious] = useState({
    open: false,
    account,
    currency,
    timezone,
  })
  const inputsChanged =
    previous.open !== open ||
    previous.account !== account ||
    previous.currency !== currency ||
    previous.timezone !== timezone
  if (inputsChanged) {
    setPrevious({ open, account, currency, timezone })
  }
  if (inputsChanged && open) {
    resetForm(account, currency, timezone)
  }

  const saveMutation = useMutation({
    mutationFn: async (payload: {
      id?: string
      name: string
      type: AccountType
      initial_balance_minor: number | null
      initial_balance_as_of_utc?: string
      statement_day: number | null
      identifiers: AccountIdentifierInput[]
    }) => {
      if (payload.id) {
        return updateAccountApi({ ...payload, id: payload.id })
      }
      return createAccountApi({
        ...payload,
        initial_balance_minor: payload.initial_balance_minor ?? 0,
      })
    },
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["accounts"] })
      void queryClient.invalidateQueries({ queryKey: ["spending"] })
      void queryClient.invalidateQueries({ queryKey: ["transactions"] })
      void queryClient.invalidateQueries({ queryKey: ["senders"] })
      void queryClient.invalidateQueries({ queryKey: ["sync-status"] })
      onSaved?.(
        variables.id
          ? `Updated ${variables.name}.`
          : `Created ${variables.name}.`
      )
      onOpenChange(false)
    },
    onError: (err) => {
      patchForm({
        formError: {
          message:
            err instanceof Error ? err.message : "Could not save account.",
        },
      })
    },
  })

  useLayoutEffect(() => {
    if (open && formError?.fieldId) {
      document.getElementById(formError.fieldId)?.focus()
    }
  }, [formError, open])

  function showFieldError(tab: AccountTab, fieldId: string, message: string) {
    patchForm({ activeTab: tab, formError: { message, fieldId } })
  }

  function handleDetailsInvalid(event: InvalidEvent<HTMLFormElement>) {
    const detailsTabIsHidden = activeTab !== "details"
    if (detailsTabIsHidden) event.preventDefault()
    const field = event.target
    if (
      !(field instanceof HTMLInputElement) ||
      field !== event.currentTarget.querySelector("input:invalid")
    ) {
      return
    }
    if (detailsTabIsHidden) {
      showFieldError("details", field.id, field.validationMessage)
    } else {
      patchForm({ formError: null })
    }
  }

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

  const identifierValueId = (key: string) => `${formId}-identifier-${key}`

  function updateIdentifier(key: string, value: string) {
    setForm((prev) => ({
      ...prev,
      identifiers: prev.identifiers.map((row) =>
        row.key === key ? { ...row, value } : row
      ),
    }))
  }

  function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    if (saveMutation.isPending) return
    patchForm({ formError: null })

    const trimmedName = name.trim()
    if (!trimmedName) {
      showFieldError("details", nameId, "Account name is required.")
      return
    }

    const cleanedIdentifiers: AccountIdentifierInput[] = []
    for (const row of identifiers) {
      const trimmed = row.value.trim()
      if (!trimmed) continue
      cleanedIdentifiers.push({ value: trimmed })
    }

    let initialBalanceMinor: number | null
    if (account && initialBalance.trim() === "") {
      initialBalanceMinor = null
    } else {
      try {
        initialBalanceMinor = parseDecimalToMinorClient(
          initialBalance,
          account?.currency || currency
        )
      } catch (err) {
        showFieldError(
          "details",
          balanceId,
          err instanceof Error ? err.message : "Invalid initial balance."
        )
        return
      }
    }

    let asOfUtc: string | undefined
    try {
      if (
        !account ||
        initialBalanceAsOf !==
          utcToDateInputValue(account.initial_balance_as_of_utc, timezone)
      ) {
        asOfUtc = dateInputToUtcIso(initialBalanceAsOf, timezone)
      }
    } catch (err) {
      showFieldError(
        "details",
        balanceDateId,
        err instanceof Error ? err.message : "Invalid date."
      )
      return
    }

    let parsedStatementDay: number | null = null
    if (type === "credit_card" && statementDay.trim() !== "") {
      const n = Number(statementDay.trim())
      if (!Number.isInteger(n) || n < 1 || n > 31) {
        showFieldError(
          "details",
          statementDayId,
          "Statement day must be a whole number between 1 and 31."
        )
        return
      }
      parsedStatementDay = n
    }

    saveMutation.mutate({
      id: account?.id,
      name: trimmedName,
      type,
      initial_balance_minor: initialBalanceMinor,
      initial_balance_as_of_utc: asOfUtc,
      statement_day: parsedStatementDay,
      identifiers: cleanedIdentifiers,
    })
  }

  const detailsFields = (
    <div className="space-y-4">
      <Field>
        <FieldLabel htmlFor={nameId}>Account name</FieldLabel>
        <Input
          ref={nameInput}
          id={nameId}
          type="text"
          required
          value={name}
          onChange={(e) => patchForm({ name: e.target.value })}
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
            if (v) patchForm({ type: v as AccountType })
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
            onChange={(e) => patchForm({ initialBalance: e.target.value })}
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
            onChange={(value) => patchForm({ initialBalanceAsOf: value })}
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
            onChange={(e) => patchForm({ statementDay: e.target.value })}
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

  const identifierFields = (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">
          Identifiers (optional)
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            setForm((prev) => ({
              ...prev,
              identifiers: [
                ...prev.identifiers,
                {
                  key: crypto.randomUUID(),
                  value: "",
                },
              ],
            }))
          }
        >
          Add identifier
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Add card last-4 digits, bank account numbers, or wallet aliases that
        appear on emails.
      </p>
      {identifiers.map((row) => {
        const valueId = identifierValueId(row.key)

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
                onChange={(e) => updateIdentifier(row.key, e.target.value)}
                placeholder="e.g. 1234 or GoPay Coins"
                className="sm:flex-1"
                {...invalidFieldProps(valueId)}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="self-start sm:self-auto"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    identifiers: prev.identifiers.filter(
                      (r) => r.key !== row.key
                    ),
                  }))
                }
              >
                Remove
              </Button>
            </div>
            {renderFieldError(valueId)}
          </div>
        )
      })}
    </div>
  )

  const errorAlert =
    formError && !formError.fieldId ? (
      <Alert variant="destructive" className="sticky top-0 z-10">
        <AlertDescription>{formError.message}</AlertDescription>
      </Alert>
    ) : null

  const actionLabel = account ? "Save changes" : "Create account"

  return (
    <CreateFormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={account ? "Edit account" : "Add account"}
      description={
        account
          ? "Update account details and starting balance."
          : `Track balances in ${currency}.`
      }
      formId={formId}
      onSubmit={handleSubmit}
      onInvalid={handleDetailsInvalid}
      submitLabel={saveMutation.isPending ? "Saving..." : actionLabel}
      submitDisabled={saveMutation.isPending}
      initialFocus={nameInput}
      finalFocus={formTrigger}
    >
      {errorAlert}
      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          if (value === "details" || value === "identifiers") {
            patchForm({ activeTab: value })
          }
        }}
        className="gap-4"
      >
        <TabsList aria-label="Account form sections" variant="line">
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="identifiers">
            <span>Identifiers</span>
            <Badge variant="secondary" className="tabular-nums">
              {identifiers.length}
            </Badge>
          </TabsTrigger>
        </TabsList>
        <TabsContent value="details" keepMounted>
          {detailsFields}
        </TabsContent>
        <TabsContent value="identifiers" keepMounted>
          {identifierFields}
        </TabsContent>
      </Tabs>
    </CreateFormDrawer>
  )
}
