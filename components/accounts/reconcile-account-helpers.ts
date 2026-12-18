import { type AccountSummary } from "@/lib/api/types.generated"
import { getErrorMessage } from "@/lib/errors"
import { dateTimeInputToUtcIso } from "@/lib/format"
import {
  parseFormattedAmountToMinor,
  type NumberFormatConfig,
} from "@/lib/number-format"

export function isBackdatedBeforeLatest(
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

function canPreviewAdjustment(
  isToday: boolean,
  account: AccountSummary,
  actualBalance: string
): boolean {
  return (
    isToday &&
    Boolean(actualBalance.trim()) &&
    account.computed_balance_minor !== null
  )
}

export function computeAdjustmentPreviewMinor(
  isToday: boolean,
  account: AccountSummary,
  actualBalance: string,
  numberFormat: NumberFormatConfig
): number | null {
  if (!canPreviewAdjustment(isToday, account, actualBalance)) {
    return null
  }
  try {
    const actualMinor = parseFormattedAmountToMinor(
      actualBalance,
      account.currency,
      numberFormat
    )
    return actualMinor - account.computed_balance_minor!
  } catch {
    return null
  }
}

type ReconcileValidationResult =
  | { ok: true; actualMinor: number; recordedAtUtc?: string }
  | { ok: false; field: "balance" | "date"; message: string }

function parseReconcileBalance(
  actualBalance: string,
  currency: string,
  numberFormat: NumberFormatConfig
): { ok: true; actualMinor: number } | { ok: false; message: string } {
  try {
    return {
      ok: true,
      actualMinor: parseFormattedAmountToMinor(
        actualBalance,
        currency,
        numberFormat
      ),
    }
  } catch (err) {
    return {
      ok: false,
      message: getErrorMessage(err, "Enter a valid actual balance."),
    }
  }
}

function parseReconcileRecordedAt(
  effectiveAsOfDate: string,
  timezone: string | null | undefined
): { ok: true; recordedAtUtc: string } | { ok: false; message: string } {
  try {
    return {
      ok: true,
      recordedAtUtc: dateTimeInputToUtcIso(
        effectiveAsOfDate,
        "23:59:59",
        timezone
      ),
    }
  } catch (err) {
    return {
      ok: false,
      message: getErrorMessage(err, "Enter a valid as-of date."),
    }
  }
}

export function validateReconcileInput({
  account,
  actualBalance,
  isToday,
  isFutureDate,
  effectiveAsOfDate,
  timezone,
  numberFormat,
}: {
  account: AccountSummary
  actualBalance: string
  isToday: boolean
  isFutureDate: boolean
  effectiveAsOfDate: string
  timezone?: string | null
  numberFormat: NumberFormatConfig
}): ReconcileValidationResult {
  const balance = parseReconcileBalance(
    actualBalance,
    account.currency,
    numberFormat
  )
  if (!balance.ok) {
    return { ok: false, field: "balance", message: balance.message }
  }
  if (isFutureDate) {
    return {
      ok: false,
      field: "date",
      message: "Reconciliation date cannot be in the future.",
    }
  }
  if (isToday) {
    return { ok: true, actualMinor: balance.actualMinor }
  }
  const recorded = parseReconcileRecordedAt(effectiveAsOfDate, timezone)
  if (!recorded.ok) {
    return { ok: false, field: "date", message: recorded.message }
  }
  return {
    ok: true,
    actualMinor: balance.actualMinor,
    recordedAtUtc: recorded.recordedAtUtc,
  }
}

export function getReconcileSubmitLabel(
  isPending: boolean,
  isSettingInitial: boolean
) {
  if (isPending) return "Saving..."
  return isSettingInitial ? "Save balance" : "Save reconciliation"
}

export function getReconcileDialogTitle(account: AccountSummary | null) {
  const accountLabel = account?.name ?? "account"
  return account?.computed_balance_minor === null
    ? `Set balance for ${accountLabel}`
    : `Reconcile ${accountLabel}`
}

export function getLastStatementDate(account: AccountSummary): string | null {
  if (account.type !== "credit_card") return null
  return account.billing_cycle?.last_statement_date ?? null
}

export function buildReconcilePayload(
  accountId: string,
  actualMinor: number,
  note: string,
  recordedAtUtc?: string
) {
  return {
    account_id: accountId,
    actual_balance_minor: actualMinor,
    note: note.trim() || null,
    ...(recordedAtUtc ? { recorded_at_utc: recordedAtUtc } : {}),
  }
}
