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
import { accountsQuery } from "@/lib/api/accounts"
import { categoriesQuery } from "@/lib/api/categories"
import { tagsQuery } from "@/lib/api/tags"
import {
  addManualTransactionApi,
  invalidateTransactionRelatedQueries,
} from "@/lib/api/transactions"
import { type AccountOption } from "@/lib/api/types.generated"
import { DEFAULT_CATEGORY } from "@/lib/categories"
import {
  dateTimeInputToUtcIso,
  getTodayDateString,
  groupAmountInput,
  parseDecimalToMinorClient,
} from "@/lib/format"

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
  const queryClient = useQueryClient()
  const formId = useId()
  const catListQuery = useQuery({ ...categoriesQuery(), enabled: open })
  const tagListQuery = useQuery({ ...tagsQuery(), enabled: open })

  const [form, setForm] = useState<AddTransactionFormState>(() =>
    createInitialFormState()
  )
  const patchForm = (patch: Partial<AddTransactionFormState>) =>
    setForm((prev) => ({ ...prev, ...patch }))
  const resetForm = (nextTimezone: string | null | undefined) =>
    setForm(createInitialFormState(nextTimezone))

  const accountQuery = useQuery({
    ...accountsQuery(),
    enabled: open && form.kind === "income",
  })

  const [previous, setPrevious] = useState({ open: false, timezone })
  if (previous.open !== open || previous.timezone !== timezone) {
    setPrevious({ open, timezone })
    if (open) {
      resetForm(timezone)
    } else {
      patchForm({ tagCreatePending: false })
    }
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

  const receivingAccount = accountQuery.data?.find(
    (account) => account.id === form.accountId
  )
  const entryCurrency =
    form.kind === "income" ? (receivingAccount?.currency ?? currency) : currency
  const submitDisabled =
    addMutation.isPending ||
    form.tagCreatePending ||
    (form.kind === "income" && !receivingAccount)

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!open || submitDisabled) return
    patchForm({ formError: null })
    try {
      const amountMinor = parseDecimalToMinorClient(form.amount, entryCurrency)
      const occurredAtUtc = dateTimeInputToUtcIso(
        form.date,
        form.time,
        timezone
      )
      const trimmedRemark = form.remark.trim()
      if (form.kind !== "income" && !trimmedRemark) {
        throw new Error("Remark is required.")
      }
      addMutation.mutate({
        kind: form.kind,
        amount_minor: amountMinor,
        occurred_at_utc: occurredAtUtc,
        remark: trimmedRemark || "Income",
        category: form.category,
        tag_ids: form.selectedTagIds,
        account_id:
          form.accountId !== UNASSIGNED_ACCOUNT ? form.accountId : null,
        note: form.note.trim() || null,
      })
    } catch (err) {
      patchForm({
        tab: "details",
        formError: err instanceof Error ? err.message : "Invalid input.",
      })
    }
  }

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
      submitLabel={addMutation.isPending ? "Adding..." : "Add transaction"}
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
            <Field>
              <FieldLabel htmlFor={`${formId}-kind`}>
                Transaction type
              </FieldLabel>
              <Select
                items={TRANSACTION_TYPE_OPTIONS}
                value={form.kind}
                onValueChange={(value) => {
                  if (value) patchForm({ kind: value })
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
            {form.kind === "income" && accountQuery.isError && (
              <Alert variant="destructive">
                <AlertDescription>
                  {accountQuery.error.message}
                </AlertDescription>
              </Alert>
            )}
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
                tagPicker: open
                  ? {
                      tags: tagListQuery.data ?? [],
                      selectedTagIds: form.selectedTagIds,
                      onChange: (next) =>
                        setForm((prev) => ({
                          ...prev,
                          selectedTagIds:
                            typeof next === "function"
                              ? next(prev.selectedTagIds)
                              : next,
                        })),
                      onCreatePendingChange: (tagCreatePending) =>
                        patchForm({ tagCreatePending }),
                      disabled: addMutation.isPending,
                    }
                  : undefined,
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
                remarkRequired: form.kind === "expense",
                remarkPlaceholder:
                  form.kind === "income" ? "Optional" : "Coffee Shop",
                currency: entryCurrency,
                amountInputProps: {
                  onBlur: () =>
                    patchForm({ amount: groupAmountInput(form.amount) }),
                  className: "tabular-nums",
                  placeholder: "0.00",
                },
                receivingAccount: form.kind === "income",
                dateLabel: "Occurred date and time",
              }}
            />
          </div>
        }
      />
    </CreateFormDrawer>
  )
}
