"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useId, useState, type SubmitEvent } from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useNumberFormat } from "@/hooks/use-number-format"
import { reconcileAccountApi } from "@/lib/api/accounts"
import { type AccountSummary } from "@/lib/api/types.generated"
import { getErrorMessage } from "@/lib/errors"
import { getTodayDateString } from "@/lib/format"
import type { NumberFormatConfig } from "@/lib/number-format"
import {
  ReconcileActualBalanceField,
  ReconcileAsOfDateField,
  ReconcileBackdatedAlert,
  ReconcileBalanceFeedback,
  ReconcileCurrentBalanceCard,
} from "./reconcile-account-fields"
import {
  buildReconcilePayload,
  computeAdjustmentPreviewMinor,
  getLastStatementDate,
  getReconcileDialogTitle,
  getReconcileSubmitLabel,
  isBackdatedBeforeLatest,
  validateReconcileInput,
} from "./reconcile-account-helpers"

function useReconcileMutation({
  accountName,
  onClose,
  onReconciled,
  onError,
}: {
  accountName: string
  onClose: () => void
  onReconciled?: (message: string) => void
  onError: (message: string) => void
}) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: reconcileAccountApi,
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["accounts"] })
      void queryClient.invalidateQueries({
        queryKey: ["accounts", "reconciliations", variables.account_id],
      })
      void queryClient.invalidateQueries({ queryKey: ["sync-status"] })
      onReconciled?.(`Reconciled ${accountName}.`)
      onClose()
    },
    onError: (err) => {
      onError(getErrorMessage(err, "Could not reconcile account."))
    },
  })
}

function useReconcileAccountForm({
  account,
  timezone,
  numberFormat,
  onClose,
  onReconciled,
}: {
  account: AccountSummary
  timezone?: string | null
  numberFormat: NumberFormatConfig
  onClose: () => void
  onReconciled?: (message: string) => void
}) {
  const todayStr = getTodayDateString(timezone)
  const [actualBalance, setActualBalance] = useState("")
  const [asOfDate, setAsOfDate] = useState(todayStr)
  const [note, setNote] = useState("")
  const [balanceError, setBalanceError] = useState<string | null>(null)
  const [dateError, setDateError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const effectiveAsOfDate = asOfDate || todayStr
  const isToday = effectiveAsOfDate === todayStr
  const isFutureDate = effectiveAsOfDate > todayStr
  const reconcileMutation = useReconcileMutation({
    accountName: account.name,
    onClose,
    onReconciled,
    onError: setFormError,
  })

  function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    if (reconcileMutation.isPending) return
    setBalanceError(null)
    setDateError(null)
    setFormError(null)

    const result = validateReconcileInput({
      account,
      actualBalance,
      isToday,
      isFutureDate,
      effectiveAsOfDate,
      timezone,
      numberFormat,
    })
    if (!result.ok) {
      const setFieldError =
        result.field === "balance" ? setBalanceError : setDateError
      setFieldError(result.message)
      return
    }

    reconcileMutation.mutate(
      buildReconcilePayload(
        account.id,
        result.actualMinor,
        note,
        result.recordedAtUtc
      )
    )
  }

  return {
    todayStr,
    actualBalance,
    note,
    setNote,
    balanceError,
    dateError,
    formError,
    effectiveAsOfDate,
    isToday,
    isFutureDate,
    isPending: reconcileMutation.isPending,
    onChangeDate: (next: string) => {
      setAsOfDate(next)
      setDateError(null)
    },
    onChangeBalance: (next: string) => {
      setActualBalance(next)
      setBalanceError(null)
    },
    handleSubmit,
  }
}

function ReconcileAccountForm({
  account,
  timezone,
  onClose,
  onReconciled,
}: {
  account: AccountSummary
  timezone?: string | null
  onClose: () => void
  onReconciled?: (message: string) => void
}) {
  const asOfDateId = useId()
  const actualBalanceId = useId()
  const noteId = useId()
  const numberFormat = useNumberFormat()
  const form = useReconcileAccountForm({
    account,
    timezone,
    numberFormat,
    onClose,
    onReconciled,
  })

  const lastStatementDate = getLastStatementDate(account)
  const isSettingInitial = account.computed_balance_minor === null
  const backdatedBeforeLatest = isBackdatedBeforeLatest(
    form.isToday,
    form.isFutureDate,
    account,
    form.effectiveAsOfDate,
    timezone
  )
  const adjustmentPreviewMinor = computeAdjustmentPreviewMinor(
    form.isToday,
    account,
    form.actualBalance,
    numberFormat
  )

  return (
    <form
      onSubmit={form.handleSubmit}
      className="space-y-4 overflow-y-auto px-4 pb-4"
    >
      <ReconcileCurrentBalanceCard account={account} />

      <ReconcileAsOfDateField
        asOfDateId={asOfDateId}
        effectiveAsOfDate={form.effectiveAsOfDate}
        todayStr={form.todayStr}
        isToday={form.isToday}
        isFutureDate={form.isFutureDate}
        lastStatementDate={lastStatementDate}
        dateError={form.dateError}
        onChangeDate={form.onChangeDate}
      />

      {backdatedBeforeLatest && account.latest_reconciliation && (
        <ReconcileBackdatedAlert
          recordedAtUtc={account.latest_reconciliation.recorded_at_utc}
          timezone={timezone}
        />
      )}

      <ReconcileActualBalanceField
        account={account}
        actualBalanceId={actualBalanceId}
        actualBalance={form.actualBalance}
        balanceError={form.balanceError}
        onChangeBalance={form.onChangeBalance}
      />

      <ReconcileBalanceFeedback
        currency={account.currency}
        adjustmentPreviewMinor={adjustmentPreviewMinor}
        isToday={form.isToday}
        isFutureDate={form.isFutureDate}
        effectiveAsOfDate={form.effectiveAsOfDate}
      />

      <Field>
        <FieldLabel htmlFor={noteId}>Note (optional)</FieldLabel>
        <Input
          id={noteId}
          type="text"
          value={form.note}
          onChange={(e) => form.setNote(e.target.value)}
          placeholder="e.g. Monthly statement check"
        />
      </Field>

      {form.formError && (
        <Alert variant="destructive">
          <AlertDescription>{form.formError}</AlertDescription>
        </Alert>
      )}

      <DrawerFooter className="px-0">
        <DrawerClose render={<Button type="button" variant="outline" />}>
          Cancel
        </DrawerClose>
        <Button type="submit" disabled={form.isPending || form.isFutureDate}>
          {getReconcileSubmitLabel(form.isPending, isSettingInitial)}
        </Button>
      </DrawerFooter>
    </form>
  )
}

export function ReconcileAccountDialog({
  open,
  onOpenChange,
  account,
  timezone,
  onReconciled,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  account: AccountSummary | null
  timezone?: string | null
  onReconciled?: (message: string) => void
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange} swipeDirection="right">
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>{getReconcileDialogTitle(account)}</DrawerTitle>
          <DrawerDescription>
            Record the actual balance from your bank or statement to anchor
            future calculations.
          </DrawerDescription>
        </DrawerHeader>

        {open && account && (
          <ReconcileAccountForm
            key={`${account.id}-${timezone ?? ""}`}
            account={account}
            timezone={timezone}
            onClose={() => onOpenChange(false)}
            onReconciled={onReconciled}
          />
        )}
      </DrawerContent>
    </Drawer>
  )
}
