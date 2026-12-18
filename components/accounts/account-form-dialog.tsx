"use client"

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

import { AccountDetailsTab } from "./account-details-tab"
import { AccountIdentifiersTab } from "./account-identifiers-tab"
import { CreateFormDrawer } from "@/components/detail-drawer-content"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useNumberFormat } from "@/hooks/use-number-format"
import {
  buildAccountFormState,
  parseAccountFormPayload,
  type AccountFormFieldIds,
  type AccountFormPayload,
  type AccountFormState,
  type AccountTab,
} from "@/lib/account-form"
import {
  createAccountApi,
  invalidateAccountRelatedQueries,
  updateAccountApi,
} from "@/lib/api/accounts"
import { type AccountSummary } from "@/lib/api/types.generated"
import { getErrorMessage } from "@/lib/errors"
import {
  minorToFormattedInput,
  type NumberFormatConfig,
} from "@/lib/number-format"

function useAccountSaveMutation({
  onSaved,
  onClose,
  onError,
}: {
  onSaved?: (message: string) => void
  onClose: () => void
  onError: (message: string) => void
}) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (payload: AccountFormPayload) => {
      if (payload.id) {
        return updateAccountApi({ ...payload, id: payload.id })
      }
      return createAccountApi({
        ...payload,
        initial_balance_minor: payload.initial_balance_minor ?? 0,
      })
    },
    onSuccess: (_data, variables) => {
      invalidateAccountRelatedQueries(queryClient)
      onSaved?.(
        variables.id
          ? `Updated ${variables.name}.`
          : `Created ${variables.name}.`
      )
      onClose()
    },
    onError: (err) => {
      onError(getErrorMessage(err, "Could not save account."))
    },
  })
}

function AccountFormTabs({
  formId,
  account,
  currency,
  fieldIds,
  nameInput,
  form,
  onPatchForm,
  onAddIdentifier,
  onUpdateIdentifier,
  onRemoveIdentifier,
}: {
  formId: string
  account?: AccountSummary | null
  currency: string
  fieldIds: AccountFormFieldIds
  nameInput: RefObject<HTMLInputElement | null>
  form: AccountFormState
  onPatchForm: (patch: Partial<AccountFormState>) => void
  onAddIdentifier: () => void
  onUpdateIdentifier: (key: string, value: string) => void
  onRemoveIdentifier: (key: string) => void
}) {
  return (
    <Tabs
      value={form.activeTab}
      onValueChange={(value) => {
        if (value === "details" || value === "identifiers") {
          onPatchForm({ activeTab: value })
        }
      }}
      className="gap-4"
    >
      <TabsList aria-label="Account form sections" variant="line">
        <TabsTrigger value="details">Details</TabsTrigger>
        <TabsTrigger value="identifiers">
          <span>Identifiers</span>
          <Badge variant="secondary" className="tabular-nums">
            {form.identifiers.length}
          </Badge>
        </TabsTrigger>
      </TabsList>
      <TabsContent value="details" keepMounted>
        <AccountDetailsTab
          account={account}
          currency={currency}
          fieldIds={fieldIds}
          nameInput={nameInput}
          name={form.name}
          type={form.type}
          initialBalance={form.initialBalance}
          initialBalanceAsOf={form.initialBalanceAsOf}
          statementDay={form.statementDay}
          formError={form.formError}
          onPatchForm={onPatchForm}
        />
      </TabsContent>
      <TabsContent value="identifiers" keepMounted>
        <AccountIdentifiersTab
          formId={formId}
          identifiers={form.identifiers}
          formError={form.formError}
          onAddIdentifier={onAddIdentifier}
          onUpdateIdentifier={onUpdateIdentifier}
          onRemoveIdentifier={onRemoveIdentifier}
        />
      </TabsContent>
    </Tabs>
  )
}

function getAccountDialogCopy(
  account: AccountSummary | null | undefined,
  currency: string
) {
  return account
    ? {
        title: "Edit account",
        description: "Update account details and starting balance.",
        actionLabel: "Save changes",
      }
    : {
        title: "Add account",
        description: `Track balances in ${currency}.`,
        actionLabel: "Create account",
      }
}

function AccountFormErrorAlert({
  formError,
}: {
  formError: AccountFormState["formError"]
}) {
  if (!formError || formError.fieldId) return null
  return (
    <Alert variant="destructive" className="sticky top-0 z-10">
      <AlertDescription>{formError.message}</AlertDescription>
    </Alert>
  )
}

function formatAccountInitialBalance(
  account: AccountSummary | null | undefined,
  currency: string,
  numberFormat: NumberFormatConfig
): string | null {
  if (!account || account.initial_balance_minor === null) return null
  return minorToFormattedInput(
    account.initial_balance_minor,
    account.currency || currency,
    numberFormat
  )
}

function useAccountFormState({
  account,
  currency,
  timezone,
  numberFormat,
}: {
  account?: AccountSummary | null
  currency: string
  timezone?: string | null
  numberFormat: NumberFormatConfig
}) {
  const [form, setForm] = useState<AccountFormState>(() =>
    buildAccountFormState(account, currency, timezone, numberFormat)
  )
  const [balanceDirty, setBalanceDirty] = useState(false)
  const [syncedFormat, setSyncedFormat] = useState(numberFormat)

  if (syncedFormat !== numberFormat) {
    setSyncedFormat(numberFormat)
    const refreshed = balanceDirty
      ? null
      : formatAccountInitialBalance(account, currency, numberFormat)
    if (refreshed !== null) {
      setForm((prev) => ({ ...prev, initialBalance: refreshed }))
    }
  }

  function patchForm(patch: Partial<AccountFormState>) {
    if ("initialBalance" in patch) setBalanceDirty(true)
    setForm((prev) => ({ ...prev, ...patch }))
  }

  return { form, setForm, patchForm }
}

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
  const formId = useId()
  const numberFormat = useNumberFormat()
  const nameInput = useRef<HTMLInputElement>(null)
  const fieldIds: AccountFormFieldIds = {
    nameId: `${formId}-name`,
    balanceId: `${formId}-balance`,
    balanceDateId: `${formId}-balance-date`,
    statementDayId: `${formId}-statement-day`,
  }

  const { form, setForm, patchForm } = useAccountFormState({
    account,
    currency,
    timezone,
    numberFormat,
  })

  const saveMutation = useAccountSaveMutation({
    onSaved,
    onClose: () => onOpenChange(false),
    onError: (message) => patchForm({ formError: { message } }),
  })

  useLayoutEffect(() => {
    if (open && form.formError?.fieldId) {
      document.getElementById(form.formError.fieldId)?.focus()
    }
  }, [form.formError, open])

  function showFieldError(tab: AccountTab, fieldId: string, message: string) {
    patchForm({ activeTab: tab, formError: { message, fieldId } })
  }

  function handleDetailsInvalid(event: InvalidEvent<HTMLFormElement>) {
    const detailsTabIsHidden = form.activeTab !== "details"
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

  function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    if (saveMutation.isPending) return
    patchForm({ formError: null })

    const parsed = parseAccountFormPayload(form, {
      account,
      currency,
      timezone,
      fieldIds,
      numberFormat,
    })
    if (!parsed.ok) {
      showFieldError(parsed.tab, parsed.fieldId, parsed.message)
      return
    }

    saveMutation.mutate(parsed.payload)
  }

  const copy = getAccountDialogCopy(account, currency)

  return (
    <CreateFormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={copy.title}
      description={copy.description}
      formId={formId}
      onSubmit={handleSubmit}
      onInvalid={handleDetailsInvalid}
      submitLabel={saveMutation.isPending ? "Saving..." : copy.actionLabel}
      submitDisabled={saveMutation.isPending}
      initialFocus={nameInput}
      finalFocus={formTrigger}
    >
      <AccountFormErrorAlert formError={form.formError} />
      <AccountFormTabs
        formId={formId}
        account={account}
        currency={currency}
        fieldIds={fieldIds}
        nameInput={nameInput}
        form={form}
        onPatchForm={patchForm}
        onAddIdentifier={() =>
          setForm((prev) => ({
            ...prev,
            identifiers: [
              ...prev.identifiers,
              { key: crypto.randomUUID(), value: "" },
            ],
          }))
        }
        onUpdateIdentifier={(key, value) =>
          setForm((prev) => ({
            ...prev,
            identifiers: prev.identifiers.map((row) =>
              row.key === key ? { ...row, value } : row
            ),
          }))
        }
        onRemoveIdentifier={(key) =>
          setForm((prev) => ({
            ...prev,
            identifiers: prev.identifiers.filter((r) => r.key !== key),
          }))
        }
      />
    </CreateFormDrawer>
  )
}
