"use client"

import { AmountInput } from "@/components/amount-input"
import { DatePicker } from "@/components/date-picker"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { useNumberFormat } from "@/hooks/use-number-format"
import { type AccountSummary } from "@/lib/api/types.generated"
import {
  formatDateString,
  formatMinorCurrency,
  formatSignedMinor,
  formatUtcInTimezone,
} from "@/lib/format"
import { minorToFormattedInput } from "@/lib/number-format"

function ReconcileDatePresets({
  effectiveAsOfDate,
  todayStr,
  isToday,
  lastStatementDate,
  onChangeDate,
}: {
  effectiveAsOfDate: string
  todayStr: string
  isToday: boolean
  lastStatementDate: string
  onChangeDate: (next: string) => void
}) {
  return (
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
  )
}

export function ReconcileAsOfDateField({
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
        <ReconcileDatePresets
          effectiveAsOfDate={effectiveAsOfDate}
          todayStr={todayStr}
          isToday={isToday}
          lastStatementDate={lastStatementDate}
          onChangeDate={onChangeDate}
        />
      )}
    </Field>
  )
}

export function ReconcileBackdatedAlert({
  recordedAtUtc,
  timezone,
}: {
  recordedAtUtc: string
  timezone?: string | null
}) {
  return (
    <Alert>
      <AlertDescription>
        This date is earlier than your latest reconciliation (
        {formatUtcInTimezone(recordedAtUtc, timezone)}). Saving records this
        historical entry, but the newer reconciliation will remain your active
        balance anchor.
      </AlertDescription>
    </Alert>
  )
}

export function ReconcileActualBalanceField({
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
  const numberFormat = useNumberFormat()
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
      <AmountInput
        id={actualBalanceId}
        autoFocus
        required
        currency={account.currency}
        allowNegative
        value={actualBalance}
        onValueChange={onChangeBalance}
        placeholder={minorToFormattedInput(
          account.computed_balance_minor ?? 0,
          account.currency,
          numberFormat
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

export function ReconcileBalanceFeedback({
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
  const numberFormat = useNumberFormat()

  return (
    <>
      {adjustmentPreviewMinor !== null && (
        <p className="text-sm">
          <span className="text-muted-foreground">Ledger adjustment: </span>
          <span className="font-medium tabular-nums">
            {formatSignedMinor(adjustmentPreviewMinor, currency, numberFormat)}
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

export function ReconcileCurrentBalanceCard({
  account,
}: {
  account: AccountSummary
}) {
  const numberFormat = useNumberFormat()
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
              account.currency,
              numberFormat
            )}
      </p>
    </div>
  )
}
