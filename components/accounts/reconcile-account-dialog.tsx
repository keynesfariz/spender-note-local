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
import { getErrorMessage } from "@/lib/errors"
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

function isBackdatedBeforeLatest(
  isToday: boolean,
  isFutureDate: boolean,
  account: AccountSummary,
  effectiveAsOfDate: string,
  timezone?: string | null
): boolean {
  if (isToday || isFutureDate || !account.latest_reconciliation) {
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
}

function computeAdjustmentPreviewMinor(
  isToday: boolean,
  account: AccountSummary,
  actualBalance: string
): number | null {
  if (
    !isToday ||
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
}

type ReconcileValidationResult =
  | { ok: true; actualMinor: number; recordedAtUtc?: string }
  | { ok: false; field: "balance" | "date"; message: string }

function validateReconcileInput({
  account,
  actualBalance,
  isToday,
  isFutureDate,
  effectiveAsOfDate,
  timezone,
}: {
  account: AccountSummary
  actualBalance: string
  isToday: boolean
  isFutureDate: boolean
  effectiveAsOfDate: string
  timezone?: string | null
}): ReconcileValidationResult {
  let actualMinor: number
  try {
    actualMinor = parseDecimalToMinorClient(actualBalance, account.currency)
  } catch (err) {
    return {
      ok: false,
      field: "balance",
      message: getErrorMessage(err, "Enter a valid actual balance."),
    }
  }
  if (isFutureDate) {
    return {
      ok: false,
      field: "date",
      message: "Reconciliation date cannot be in the future.",
    }
  }
  if (isToday) {
    return { ok: true, actualMinor }
  }
  try {
    const recordedAtUtc = dateTimeInputToUtcIso(
      effectiveAsOfDate,
      "23:59:59",
      timezone
    )
    return { ok: true, actualMinor, recordedAtUtc }
  } catch (err) {
    return {
      ok: false,
      field: "date",
      message: getErrorMessage(err, "Enter a valid as-of date."),
    }
  }
}

function ReconcileAsOfDateField({
  asOfDateId,
  effectiveAsOfDate,
  todayStr,
  isToday,
  isFutureDate,
  lastStatementDate,
  dateError,
  onChangeDate,
}: {
  asOfDateId: string
  effectiveAsOfDate: string
  todayStr: string
  isToday: boolean
  isFutureDate: boolean
  lastStatementDate: string | null
  dateError: string | null
  onChangeDate: (next: string) => void
}) {
  const displayDateError =
    dateError ??
    (isFutureDate ? "Reconciliation date cannot be in the future." : null)

  return (
    <Field>
      <FieldLabel htmlFor={asOfDateId}>As of date</FieldLabel>
      <DatePicker
        id={asOfDateId}
        value={effectiveAsOfDate}
        onChange={onChangeDate}
        ariaLabel="As of date"
      />
      {displayDateError && (
        <FieldError id={`${asOfDateId}-error`}>{displayDateError}</FieldError>
      )}
      {lastStatementDate && (
        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            type="button"
            size="sm"
            variant={isToday ? "secondary" : "outline"}
            onClick={() => onChangeDate(todayStr)}
          >
            Today
          </Button>
          <Button
            type="button"
            size="sm"
            variant={
              effectiveAsOfDate === lastStatementDate ? "secondary" : "outline"
            }
            onClick={() => onChangeDate(lastStatementDate)}
          >
            Last statement ({formatDateString(lastStatementDate)})
          </Button>
        </div>
      )}
    </Field>
  )
}

function ReconcileActualBalanceField({
  account,
  actualBalanceId,
  actualBalance,
  balanceError,
  onChangeBalance,
}: {
  account: AccountSummary
  actualBalanceId: string
  actualBalance: string
  balanceError: string | null
  onChangeBalance: (next: string) => void
}) {
  const isCreditCard = account.type === "credit_card"
  const errorId = `${actualBalanceId}-error`
  const invalidProps = balanceError
    ? { "aria-invalid": true as const, "aria-describedby": errorId }
    : undefined

  return (
    <Field>
      <FieldLabel htmlFor={actualBalanceId}>
        {isCreditCard
          ? `Balance owed (${account.currency})`
          : `Actual balance (${account.currency})`}
      </FieldLabel>
      <Input
        id={actualBalanceId}
        type="text"
        inputMode="decimal"
        autoFocus
        required
        value={actualBalance}
        onChange={(e) => onChangeBalance(e.target.value)}
        placeholder={minorToDecimalInput(
          account.computed_balance_minor ?? 0,
          account.currency
        )}
        {...invalidProps}
      />
      {balanceError && <FieldError id={errorId}>{balanceError}</FieldError>}
      {isCreditCard && (
        <FieldDescription>
          Enter a positive amount for what you currently owe.
        </FieldDescription>
      )}
    </Field>
  )
}

function ReconcileBalanceFeedback({
  currency,
  adjustmentPreviewMinor,
  isToday,
  isFutureDate,
  effectiveAsOfDate,
}: {
  currency: string
  adjustmentPreviewMinor: number | null
  isToday: boolean
  isFutureDate: boolean
  effectiveAsOfDate: string
}) {
  return (
    <>
      {adjustmentPreviewMinor !== null && (
        <p className="text-sm">
          <span className="text-muted-foreground">Ledger adjustment: </span>
          <span className="font-medium tabular-nums">
            {formatSignedMinor(adjustmentPreviewMinor, currency)}
          </span>
        </p>
      )}

      {!isToday && !isFutureDate && (
        <p className="text-xs text-muted-foreground">
          Anchors at end of day ({formatDateString(effectiveAsOfDate)}).
          Subsequent transactions add to this balance, and the adjustment is
          calculated as of that date.
        </p>
      )}
    </>
  )
}

function ReconcileCurrentBalanceCard({
  account,
}: {
  account: AccountSummary
}) {
  const isSettingInitial = account.computed_balance_minor === null

  return (
    <div className="rounded-xl border bg-muted/40 px-4 py-3">
      <p className="text-xs text-muted-foreground">
        {isSettingInitial ? "Starting balance" : "Current ledger balance"}
      </p>
      <p className="font-heading font-semibold tabular-nums">
        {isSettingInitial
          ? "Unknown — enter actual balance to set it"
          : formatMinorCurrency(
              account.computed_balance_minor!,
              account.currency
            )}
      </p>
    </div>
  )
}

function getReconcileSubmitLabel(isPending: boolean, isSettingInitial: boolean) {
  if (isPending) return "Saving..."
  return isSettingInitial ? "Save balance" : "Save reconciliation"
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
  const queryClient = useQueryClient()
  const asOfDateId = useId()
  const actualBalanceId = useId()
  const noteId = useId()
  const todayStr = getTodayDateString(timezone)

  const [actualBalance, setActualBalance] = useState("")
  const [asOfDate, setAsOfDate] = useState(todayStr)
  const [note, setNote] = useState("")
  const [balanceError, setBalanceError] = useState<string | null>(null)
  const [dateError, setDateError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const lastStatementDate =
    account.type === "credit_card"
      ? (account.billing_cycle?.last_statement_date ?? null)
      : null
  const effectiveAsOfDate = asOfDate || todayStr
  const isToday = effectiveAsOfDate === todayStr
  const isFutureDate = effectiveAsOfDate > todayStr
  const isSettingInitial = account.computed_balance_minor === null

  const backdatedBeforeLatest = useMemo(
    () =>
      isBackdatedBeforeLatest(
        isToday,
        isFutureDate,
        account,
        effectiveAsOfDate,
        timezone
      ),
    [isToday, isFutureDate, account, effectiveAsOfDate, timezone]
  )

  const adjustmentPreviewMinor = useMemo(
    () => computeAdjustmentPreviewMinor(isToday, account, actualBalance),
    [isToday, account, actualBalance]
  )

  const reconcileMutation = useMutation({
    mutationFn: reconcileAccountApi,
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["accounts"] })
      void queryClient.invalidateQueries({
        queryKey: ["accounts", "reconciliations", variables.account_id],
      })
      void queryClient.invalidateQueries({ queryKey: ["sync-status"] })
      onReconciled?.(`Reconciled ${account.name}.`)
      onClose()
    },
    onError: (err) => {
      setFormError(getErrorMessage(err, "Could not reconcile account."))
    },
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
    })
    if (!result.ok) {
      const setFieldError =
        result.field === "balance" ? setBalanceError : setDateError
      setFieldError(result.message)
      return
    }

    reconcileMutation.mutate({
      account_id: account.id,
      actual_balance_minor: result.actualMinor,
      note: note.trim() || null,
      ...(result.recordedAtUtc
        ? { recorded_at_utc: result.recordedAtUtc }
        : {}),
    })
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 overflow-y-auto px-4 pb-4"
    >
      <ReconcileCurrentBalanceCard account={account} />

      <ReconcileAsOfDateField
        asOfDateId={asOfDateId}
        effectiveAsOfDate={effectiveAsOfDate}
        todayStr={todayStr}
        isToday={isToday}
        isFutureDate={isFutureDate}
        lastStatementDate={lastStatementDate}
        dateError={dateError}
        onChangeDate={(next) => {
          setAsOfDate(next)
          setDateError(null)
        }}
      />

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

      <ReconcileActualBalanceField
        account={account}
        actualBalanceId={actualBalanceId}
        actualBalance={actualBalance}
        balanceError={balanceError}
        onChangeBalance={(next) => {
          setActualBalance(next)
          setBalanceError(null)
        }}
      />

      <ReconcileBalanceFeedback
        currency={account.currency}
        adjustmentPreviewMinor={adjustmentPreviewMinor}
        isToday={isToday}
        isFutureDate={isFutureDate}
        effectiveAsOfDate={effectiveAsOfDate}
      />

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
          {getReconcileSubmitLabel(
            reconcileMutation.isPending,
            isSettingInitial
          )}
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
  const isSettingInitial = account?.computed_balance_minor === null
  const accountLabel = account?.name ?? "account"

  return (
    <Drawer open={open} onOpenChange={onOpenChange} swipeDirection="right">
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>
            {isSettingInitial
              ? `Set balance for ${accountLabel}`
              : `Reconcile ${accountLabel}`}
          </DrawerTitle>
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
