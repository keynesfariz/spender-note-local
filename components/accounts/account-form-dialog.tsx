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
import {
  buildAccountFormState,
  parseAccountFormPayload,
  type AccountFormFieldIds,
  type AccountFormPayload,
  type AccountFormState,
  type AccountTab,
} from "@/lib/account-form"
import { createAccountApi, updateAccountApi } from "@/lib/api/accounts"
import { type AccountSummary } from "@/lib/api/types.generated"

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
  const fieldIds: AccountFormFieldIds = {
    nameId: `${formId}-name`,
    balanceId: `${formId}-balance`,
    balanceDateId: `${formId}-balance-date`,
    statementDayId: `${formId}-statement-day`,
  }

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

  function addIdentifier() {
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

  function updateIdentifier(key: string, value: string) {
    setForm((prev) => ({
      ...prev,
      identifiers: prev.identifiers.map((row) =>
        row.key === key ? { ...row, value } : row
      ),
    }))
  }

  function removeIdentifier(key: string) {
    setForm((prev) => ({
      ...prev,
      identifiers: prev.identifiers.filter((r) => r.key !== key),
    }))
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
    })
    if (!parsed.ok) {
      showFieldError(parsed.tab, parsed.fieldId, parsed.message)
      return
    }

    saveMutation.mutate(parsed.payload)
  }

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
          <AccountDetailsTab
            account={account}
            currency={currency}
            fieldIds={fieldIds}
            nameInput={nameInput}
            name={name}
            type={type}
            initialBalance={initialBalance}
            initialBalanceAsOf={initialBalanceAsOf}
            statementDay={statementDay}
            formError={formError}
            onPatchForm={patchForm}
          />
        </TabsContent>
        <TabsContent value="identifiers" keepMounted>
          <AccountIdentifiersTab
            formId={formId}
            identifiers={identifiers}
            formError={formError}
            onAddIdentifier={addIdentifier}
            onUpdateIdentifier={updateIdentifier}
            onRemoveIdentifier={removeIdentifier}
          />
        </TabsContent>
      </Tabs>
    </CreateFormDrawer>
  )
}
