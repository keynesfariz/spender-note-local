import { type AccountSummary } from "@/lib/api/types.generated"
import { getErrorMessage } from "@/lib/errors"
import {
  dateTimeInputToUtcIso,
  parseDecimalToMinorClient,
} from "@/lib/format"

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

export function computeAdjustmentPreviewMinor(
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

export function validateReconcileInput({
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
