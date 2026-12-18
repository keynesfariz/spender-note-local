"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useId, useState, type SubmitEvent } from "react"
import { flushSync } from "react-dom"

import { CreateFormDrawer } from "@/components/detail-drawer-content"
import {
  TransactionForm,
  TransactionFormFields,
  UNASSIGNED_ACCOUNT,
} from "@/components/transactions/transaction-form"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Field, FieldLabel } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useNumberFormat } from "@/hooks/use-number-format"
import { accountsQuery } from "@/lib/api/accounts"
import { categoriesQuery } from "@/lib/api/categories"
import { tagsQuery } from "@/lib/api/tags"
import {
  addManualTransactionApi,
  invalidateTransactionRelatedQueries,
} from "@/lib/api/transactions"
import { type AccountOption } from "@/lib/api/types.generated"
import { DEFAULT_CATEGORY } from "@/lib/categories"
import { dateTimeInputToUtcIso, getTodayDateString } from "@/lib/format"
import {
  minorToFormattedInput,
  parseFormattedAmountToMinor,
  type NumberFormatConfig,
} from "@/lib/number-format"

const TRANSACTION_TYPE_OPTIONS = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
] as const

type AddTransactionFormState = {
  kind: "expense" | "income"
  amount: string
  remark: string
  category: string
  selectedTagIds: string[]
  tagCreatePending: boolean
  accountId: string
  date: string
  time: string
  tab: string
  note: string
  formError: string | null
}

function createInitialFormState(
  timezone?: string | null
): AddTransactionFormState {
  return {
    kind: "expense",
    amount: "",
    remark: "",
    category: DEFAULT_CATEGORY,
    selectedTagIds: [],
    tagCreatePending: false,
    accountId: UNASSIGNED_ACCOUNT,
    date: timezone !== undefined ? getTodayDateString(timezone) : "",
    time: "00:00",
    tab: "details",
    note: "",
    formError: null,
  }
}

function buildManualTransactionPayload(
  form: AddTransactionFormState,
  entryCurrency: string,
  timezone: string | null | undefined,
  numberFormat: NumberFormatConfig
) {
  const amountMinor = parseFormattedAmountToMinor(
    form.amount,
    entryCurrency,
    numberFormat,
    { requirePositive: true }
  )
  const occurredAtUtc = dateTimeInputToUtcIso(form.date, form.time, timezone)
  const trimmedRemark = form.remark.trim()
  if (form.kind !== "income" && !trimmedRemark) {
    throw new Error("Remark is required.")
  }
  return {
    kind: form.kind,
    amount_minor: amountMinor,
    occurred_at_utc: occurredAtUtc,
    remark: trimmedRemark || "Income",
    category: form.category,
    tag_ids: form.selectedTagIds,
    account_id: form.accountId !== UNASSIGNED_ACCOUNT ? form.accountId : null,
    note: form.note.trim() || null,
  }
}

function TransactionKindField({
  formId,
  kind,
  accountError,
  onKindChange,
}: {
  formId: string
  kind: "expense" | "income"
  accountError: string | null
  onKindChange: (kind: "expense" | "income") => void
}) {
  return (
    <>
      <Field>
        <FieldLabel htmlFor={`${formId}-kind`}>Transaction type</FieldLabel>
        <Select
          items={TRANSACTION_TYPE_OPTIONS}
          value={kind}
          onValueChange={(value) => {
            if (value) onKindChange(value)
          }}
        >
          <SelectTrigger id={`${formId}-kind`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TRANSACTION_TYPE_OPTIONS.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {accountError && (
        <Alert variant="destructive">
          <AlertDescription>{accountError}</AlertDescription>
        </Alert>
      )}
    </>
  )
}

function resolveNextSelectedTags(
  prev: string[],
  next: string[] | ((current: string[]) => string[])
): string[] {
  return typeof next === "function" ? next(prev) : next
}

function getAccountLoadError(isError: boolean, error: Error | null) {
  if (!isError) return null
  return error?.message ?? "Failed to load accounts."
}

function deriveIncomeEntryState({
  isIncome,
  accountId,
  accounts,
  defaultCurrency,
  isError,
  error,
}: {
  isIncome: boolean
  accountId: string
  accounts: { id: string; currency: string }[] | undefined
  defaultCurrency: string
  isError: boolean
  error: Error | null
}) {
  if (!isIncome) {
    return {
      entryCurrency: defaultCurrency,
      missingReceivingAccount: false,
      accountError: null,
    }
  }
  const receivingAccount = accounts?.find((account) => account.id === accountId)
  return {
    entryCurrency: receivingAccount?.currency ?? defaultCurrency,
    missingReceivingAccount: !receivingAccount,
    accountError: getAccountLoadError(isError, error),
  }
}

function useAddTransactionForm({
  open,
  currency,
  timezone,
  numberFormat,
  onOpenChange,
}: {
  open: boolean
  currency: string
  timezone: string | null | undefined
  numberFormat: NumberFormatConfig
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState<AddTransactionFormState>(() =>
    createInitialFormState()
  )
  const patchForm = (patch: Partial<AddTransactionFormState>) =>
    setForm((prev) => ({ ...prev, ...patch }))

  const isIncome = form.kind === "income"
  const accountQuery = useQuery({
    ...accountsQuery(),
    enabled: open && isIncome,
  })

  const [previous, setPrevious] = useState({ open: false, timezone })
  if (previous.open !== open || previous.timezone !== timezone) {
    setPrevious({ open, timezone })
    setForm((prev) =>
      open
        ? createInitialFormState(timezone)
        : { ...prev, tagCreatePending: false }
    )
  }

  const addMutation = useMutation({
    mutationFn: addManualTransactionApi,
    onSuccess: () => {
      invalidateTransactionRelatedQueries(queryClient)
      onOpenChange(false)
    },
    onError: (err) => {
      patchForm({
        formError:
          err instanceof Error ? err.message : "Failed to add transaction.",
      })
    },
  })

  const { entryCurrency, missingReceivingAccount, accountError } =
    deriveIncomeEntryState({
      isIncome,
      accountId: form.accountId,
      accounts: accountQuery.data,
      defaultCurrency: currency,
      isError: accountQuery.isError,
      error: accountQuery.error,
    })

  const submitDisabled =
    addMutation.isPending || form.tagCreatePending || missingReceivingAccount

  const updateSelectedTags = (
    next: string[] | ((prev: string[]) => string[])
  ) =>
    setForm((prev) => ({
      ...prev,
      selectedTagIds: resolveNextSelectedTags(prev.selectedTagIds, next),
    }))

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!open || submitDisabled) return
    patchForm({ formError: null })
    try {
      addMutation.mutate(
        buildManualTransactionPayload(
          form,
          entryCurrency,
          timezone,
          numberFormat
        )
      )
    } catch (err) {
      patchForm({
        tab: "details",
        formError: err instanceof Error ? err.message : "Invalid input.",
      })
    }
  }

  return {
    form,
    isIncome,
    entryCurrency,
    submitDisabled,
    accountError,
    isPending: addMutation.isPending,
    patchForm,
    updateSelectedTags,
    handleSubmit,
  }
}

export function AddTransactionDialog({
  open,
  onOpenChange,
  accounts,
  currency,
  timezone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  accounts: AccountOption[]
  currency: string
  timezone: string | null | undefined
}) {
  const formId = useId()
  const numberFormat = useNumberFormat()
  const catListQuery = useQuery({ ...categoriesQuery(), enabled: open })
  const tagListQuery = useQuery({ ...tagsQuery(), enabled: open })
  const {
    form,
    isIncome,
    entryCurrency,
    submitDisabled,
    accountError,
    isPending,
    patchForm,
    updateSelectedTags,
    handleSubmit,
  } = useAddTransactionForm({
    open,
    currency,
    timezone,
    numberFormat,
    onOpenChange,
  })

  const tagPicker = open
    ? {
        tags: tagListQuery.data ?? [],
        selectedTagIds: form.selectedTagIds,
        onChange: updateSelectedTags,
        onCreatePendingChange: (tagCreatePending: boolean) =>
          patchForm({ tagCreatePending }),
        disabled: isPending,
      }
    : undefined

  return (
    <CreateFormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Add manual transaction"
      description="Record an expense or credit a receiving account with income."
      formId={formId}
      onSubmit={handleSubmit}
      onInvalid={() => {
        if (form.tab !== "details") {
          // Reveal the invalid input before the browser tries to focus it.
          flushSync(() => patchForm({ tab: "details" }))
        }
      }}
      submitLabel={isPending ? "Adding..." : "Add transaction"}
      submitDisabled={submitDisabled}
    >
      {form.formError && (
        <Alert variant="destructive">
          <AlertDescription>{form.formError}</AlertDescription>
        </Alert>
      )}

      <TransactionForm
        value={form.tab}
        onValueChange={(tab) => patchForm({ tab })}
        note={{
          value: form.note,
          onChange: (note) => patchForm({ note }),
        }}
        details={
          <div className="space-y-4">
            <TransactionKindField
              formId={formId}
              kind={form.kind}
              accountError={accountError}
              onKindChange={(kind) => patchForm({ kind })}
            />
            <TransactionFormFields
              values={{
                remark: form.remark,
                amount: form.amount,
                category: form.category,
                accountId: form.accountId,
                date: form.date,
                time: form.time,
              }}
              options={{
                categories: catListQuery.data,
                accounts,
                tagPicker,
                tagPickerKey: String(timezone),
              }}
              handlers={{
                onRemarkChange: (remark) => patchForm({ remark }),
                onAmountChange: (amount) => patchForm({ amount }),
                onCategoryChange: (category) => patchForm({ category }),
                onAccountChange: (accountId) => patchForm({ accountId }),
                onDateChange: (date) => patchForm({ date }),
                onTimeChange: (time) => patchForm({ time }),
              }}
              meta={{
                remarkRequired: !isIncome,
                remarkPlaceholder: isIncome ? "Optional" : "Coffee Shop",
                currency: entryCurrency,
                amountInputProps: {
                  placeholder: minorToFormattedInput(
                    0,
                    entryCurrency,
                    numberFormat
                  ),
                },
                receivingAccount: isIncome,
                dateLabel: "Occurred date and time",
              }}
            />
          </div>
        }
      />
    </CreateFormDrawer>
  )
}
