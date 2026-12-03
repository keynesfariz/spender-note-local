"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useId, useMemo, useState, type SubmitEvent } from "react"

import { DatePicker } from "@/components/date-picker"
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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { reconcileAccountApi } from "@/lib/api/accounts"
import { type AccountSummary } from "@/lib/api/types.generated"
import {
  dateTimeInputToUtcIso,
  formatDateString,
  formatMinorCurrency,
  formatSignedMinor,
  formatUtcInTimezone,
  getTodayDateString,
  minorToDecimalInput,
  parseDecimalToMinorClient,
} from "@/lib/format"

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
  const queryClient = useQueryClient()
  const asOfDateId = useId()
  const actualBalanceId = useId()
  const noteId = useId()
  const [actualBalance, setActualBalance] = useState("")
  const [asOfDate, setAsOfDate] = useState("")
  const [note, setNote] = useState("")
  const [balanceError, setBalanceError] = useState<string | null>(null)
  const [dateError, setDateError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const todayStr = getTodayDateString(timezone)
  const lastStatementDate =
    account?.type === "credit_card"
      ? (account.billing_cycle?.last_statement_date ?? null)
      : null

  const [previous, setPrevious] = useState({ open: false, account, timezone })
  if (
    previous.open !== open ||
    previous.account !== account ||
    previous.timezone !== timezone
  ) {
    setPrevious({ open, account, timezone })
    if (open) {
      setActualBalance("")
      setAsOfDate(todayStr)
      setNote("")
      setBalanceError(null)
      setDateError(null)
      setFormError(null)
    }
  }

  const effectiveAsOfDate = asOfDate || todayStr
  const isToday = effectiveAsOfDate === todayStr
  const isFutureDate = effectiveAsOfDate > todayStr

  const backdatedBeforeLatest = useMemo(() => {
    if (isToday || isFutureDate || !account?.latest_reconciliation) {
      return false
    }
    try {
      const targetUtc = dateTimeInputToUtcIso(
        effectiveAsOfDate,
        "23:59:59",
        timezone
      )
      return targetUtc < account.latest_reconciliation.recorded_at_utc
    } catch {
      return false
    }
  }, [isToday, isFutureDate, account, effectiveAsOfDate, timezone])

  const adjustmentPreviewMinor = useMemo(() => {
    if (
      !isToday ||
      !account ||
      !actualBalance.trim() ||
      account.computed_balance_minor === null
    ) {
      return null
    }
    try {
      const actualMinor = parseDecimalToMinorClient(
        actualBalance,
        account.currency
      )
      return actualMinor - account.computed_balance_minor
    } catch {
      return null
    }
  }, [isToday, account, actualBalance])

  const reconcileMutation = useMutation({
    mutationFn: reconcileAccountApi,
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["accounts"] })
      void queryClient.invalidateQueries({
        queryKey: ["accounts", "reconciliations", variables.account_id],
      })
      void queryClient.invalidateQueries({ queryKey: ["sync-status"] })
      if (account) {
        onReconciled?.(`Reconciled ${account.name}.`)
      }
      onOpenChange(false)
    },
    onError: (err) => {
      setFormError(
        err instanceof Error ? err.message : "Could not reconcile account."
      )
    },
  })

  function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!account || reconcileMutation.isPending) return
    setBalanceError(null)
    setDateError(null)
    setFormError(null)
    let actualMinor: number
    try {
      actualMinor = parseDecimalToMinorClient(actualBalance, account.currency)
    } catch (err) {
      setBalanceError(
        err instanceof Error ? err.message : "Enter a valid actual balance."
      )
      return
    }
    if (isFutureDate) {
      setDateError("Reconciliation date cannot be in the future.")
      return
    }
    let recordedAtUtc: string | undefined
    if (!isToday) {
      try {
        recordedAtUtc = dateTimeInputToUtcIso(
          effectiveAsOfDate,
          "23:59:59",
          timezone
        )
      } catch (err) {
        setDateError(
          err instanceof Error ? err.message : "Enter a valid as-of date."
        )
        return
      }
    }
    reconcileMutation.mutate({
      account_id: account.id,
      actual_balance_minor: actualMinor,
      note: note.trim() || null,
      ...(recordedAtUtc ? { recorded_at_utc: recordedAtUtc } : {}),
    })
  }

  const isSettingInitial = account?.computed_balance_minor === null

  return (
    <Drawer open={open} onOpenChange={onOpenChange} swipeDirection="right">
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>
            {isSettingInitial
              ? `Set balance for ${account?.name ?? "account"}`
              : `Reconcile ${account?.name ?? "account"}`}
          </DrawerTitle>
          <DrawerDescription>
            Record the actual balance from your bank or statement to anchor
            future calculations.
          </DrawerDescription>
        </DrawerHeader>

        {account && (
          <form
            onSubmit={handleSubmit}
            className="space-y-4 overflow-y-auto px-4 pb-4"
          >
            <div className="rounded-xl border bg-muted/40 px-4 py-3">
              <p className="text-xs text-muted-foreground">
                {isSettingInitial
                  ? "Starting balance"
                  : "Current ledger balance"}
              </p>
              <p className="font-heading font-semibold tabular-nums">
                {account.computed_balance_minor === null
                  ? "Unknown — enter actual balance to set it"
                  : formatMinorCurrency(
                      account.computed_balance_minor,
                      account.currency
                    )}
              </p>
            </div>

            <Field>
              <FieldLabel htmlFor={asOfDateId}>As of date</FieldLabel>
              <DatePicker
                id={asOfDateId}
                value={effectiveAsOfDate}
                onChange={(next) => {
                  setAsOfDate(next)
                  setDateError(null)
                }}
                ariaLabel="As of date"
              />
              {(dateError || isFutureDate) && (
                <FieldError id={`${asOfDateId}-error`}>
                  {dateError ?? "Reconciliation date cannot be in the future."}
                </FieldError>
              )}
              {lastStatementDate && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant={isToday ? "secondary" : "outline"}
                    onClick={() => setAsOfDate(todayStr)}
                  >
                    Today
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      effectiveAsOfDate === lastStatementDate
                        ? "secondary"
                        : "outline"
                    }
                    onClick={() => setAsOfDate(lastStatementDate)}
                  >
                    Last statement ({formatDateString(lastStatementDate)})
                  </Button>
                </div>
              )}
            </Field>

            {backdatedBeforeLatest && account.latest_reconciliation && (
              <Alert>
                <AlertDescription>
                  This date is earlier than your latest reconciliation (
                  {formatUtcInTimezone(
                    account.latest_reconciliation.recorded_at_utc,
                    timezone
                  )}
                  ). Saving records this historical entry, but the newer
                  reconciliation will remain your active balance anchor.
                </AlertDescription>
              </Alert>
            )}

            <Field>
              <FieldLabel htmlFor={actualBalanceId}>
                {account.type === "credit_card"
                  ? `Balance owed (${account.currency})`
                  : `Actual balance (${account.currency})`}
              </FieldLabel>
              <Input
                id={actualBalanceId}
                type="text"
                inputMode="decimal"
                autoFocus
                required
                aria-invalid={balanceError ? true : undefined}
                aria-describedby={
                  balanceError ? `${actualBalanceId}-error` : undefined
                }
                value={actualBalance}
                onChange={(e) => {
                  setActualBalance(e.target.value)
                  if (balanceError) setBalanceError(null)
                }}
                placeholder={minorToDecimalInput(
                  account.computed_balance_minor ?? 0,
                  account.currency
                )}
              />
              {balanceError && (
                <FieldError id={`${actualBalanceId}-error`}>
                  {balanceError}
                </FieldError>
              )}
              {account.type === "credit_card" && (
                <FieldDescription>
                  Enter a positive amount for what you currently owe.
                </FieldDescription>
              )}
            </Field>

            {adjustmentPreviewMinor !== null && (
              <p className="text-sm">
                <span className="text-muted-foreground">
                  Ledger adjustment:{" "}
                </span>
                <span className="font-medium tabular-nums">
                  {formatSignedMinor(adjustmentPreviewMinor, account.currency)}
                </span>
              </p>
            )}

            {!isToday && !isFutureDate && (
              <p className="text-xs text-muted-foreground">
                Anchors at end of day ({formatDateString(effectiveAsOfDate)}).
                Subsequent transactions add to this balance, and the adjustment
                is calculated as of that date.
              </p>
            )}

            <Field>
              <FieldLabel htmlFor={noteId}>Note (optional)</FieldLabel>
              <Input
                id={noteId}
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Monthly statement check"
              />
            </Field>

            {formError && (
              <Alert variant="destructive">
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}

            <DrawerFooter className="px-0">
              <DrawerClose render={<Button type="button" variant="outline" />}>
                Cancel
              </DrawerClose>
              <Button
                type="submit"
                disabled={reconcileMutation.isPending || isFutureDate}
              >
                {reconcileMutation.isPending
                  ? "Saving..."
                  : isSettingInitial
                    ? "Save balance"
                    : "Save reconciliation"}
              </Button>
            </DrawerFooter>
          </form>
        )}
      </DrawerContent>
    </Drawer>
  )
}
