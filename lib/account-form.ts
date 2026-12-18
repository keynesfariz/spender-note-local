import {
  type AccountIdentifierInput,
  type AccountSummary,
  type AccountType,
} from "@/lib/api/types.generated"
import { getErrorMessage } from "@/lib/errors"
import {
  dateInputToUtcIso,
  getTodayDateString,
  utcToDateInputValue,
} from "@/lib/format"
import {
  minorToFormattedInput,
  parseFormattedAmountToMinor,
  type NumberFormatConfig,
} from "@/lib/number-format"

export interface IdentifierDraft {
  key: string
  value: string
}

export type AccountTab = "details" | "identifiers"

export interface AccountFormError {
  message: string
  fieldId?: string
}

export interface AccountFormState {
  activeTab: AccountTab
  name: string
  type: AccountType
  initialBalance: string
  initialBalanceAsOf: string
  statementDay: string
  identifiers: IdentifierDraft[]
  formError: AccountFormError | null
}

export interface AccountFormFieldIds {
  nameId: string
  balanceId: string
  balanceDateId: string
  statementDayId: string
}

export interface AccountFormPayload {
  id?: string
  name: string
  type: AccountType
  initial_balance_minor: number | null
  initial_balance_as_of_utc?: string
  statement_day: number | null
  identifiers: AccountIdentifierInput[]
}

type AccountFormValidationResult =
  | { ok: true; payload: AccountFormPayload }
  | { ok: false; tab: AccountTab; fieldId: string; message: string }

export function buildAccountFormState(
  account: AccountSummary | null | undefined,
  currency: string,
  timezone: string | null | undefined,
  numberFormat: NumberFormatConfig
): AccountFormState {
  if (account) {
    return {
      activeTab: "details",
      name: account.name,
      type: account.type,
      initialBalance:
        account.initial_balance_minor === null
          ? ""
          : minorToFormattedInput(
              account.initial_balance_minor,
              account.currency || currency,
              numberFormat
            ),
      initialBalanceAsOf: utcToDateInputValue(
        account.initial_balance_as_of_utc,
        timezone
      ),
      statementDay:
        account.statement_day !== null && account.statement_day !== undefined
          ? String(account.statement_day)
          : "",
      identifiers: (account.identifiers ?? []).map((id) => ({
        key: id.id,
        value: id.value,
      })),
      formError: null,
    }
  }
  return {
    activeTab: "details",
    name: "",
    type: "debit_card",
    initialBalance: "0",
    initialBalanceAsOf: getTodayDateString(timezone),
    statementDay: "",
    identifiers: [],
    formError: null,
  }
}

type FieldParseResult<T> =
  { ok: true; value: T } | { ok: false; message: string }

function parseInitialBalanceMinor(
  rawBalance: string,
  account: AccountSummary | null | undefined,
  currency: string,
  numberFormat: NumberFormatConfig
): FieldParseResult<number | null> {
  if (account && rawBalance.trim() === "") {
    return { ok: true, value: null }
  }
  try {
    return {
      ok: true,
      value: parseFormattedAmountToMinor(
        rawBalance,
        account?.currency || currency,
        numberFormat
      ),
    }
  } catch (err) {
    return {
      ok: false,
      message: getErrorMessage(err, "Invalid initial balance."),
    }
  }
}

function parseInitialBalanceAsOfUtc(
  rawAsOf: string,
  account: AccountSummary | null | undefined,
  timezone: string | null | undefined
): FieldParseResult<string | undefined> {
  const unchanged =
    account &&
    rawAsOf === utcToDateInputValue(account.initial_balance_as_of_utc, timezone)
  if (unchanged) {
    return { ok: true, value: undefined }
  }
  try {
    return { ok: true, value: dateInputToUtcIso(rawAsOf, timezone) }
  } catch (err) {
    return { ok: false, message: getErrorMessage(err, "Invalid date.") }
  }
}

function parseStatementDay(
  type: AccountType,
  rawStatementDay: string
): FieldParseResult<number | null> {
  const trimmed = rawStatementDay.trim()
  if (type !== "credit_card" || trimmed === "") {
    return { ok: true, value: null }
  }
  const n = Number(trimmed)
  if (!Number.isInteger(n) || n < 1 || n > 31) {
    return {
      ok: false,
      message: "Statement day must be a whole number between 1 and 31.",
    }
  }
  return { ok: true, value: n }
}

export function parseAccountFormPayload(
  form: AccountFormState,
  context: {
    account?: AccountSummary | null
    currency: string
    timezone?: string | null
    fieldIds: AccountFormFieldIds
    numberFormat: NumberFormatConfig
  }
): AccountFormValidationResult {
  const { account, currency, timezone, fieldIds, numberFormat } = context
  const fail = (
    fieldId: string,
    message: string
  ): AccountFormValidationResult => ({
    ok: false,
    tab: "details",
    fieldId,
    message,
  })

  const trimmedName = form.name.trim()
  if (!trimmedName) {
    return fail(fieldIds.nameId, "Account name is required.")
  }

  const balance = parseInitialBalanceMinor(
    form.initialBalance,
    account,
    currency,
    numberFormat
  )
  if (!balance.ok) {
    return fail(fieldIds.balanceId, balance.message)
  }

  const asOf = parseInitialBalanceAsOfUtc(
    form.initialBalanceAsOf,
    account,
    timezone
  )
  if (!asOf.ok) {
    return fail(fieldIds.balanceDateId, asOf.message)
  }

  const statementDay = parseStatementDay(form.type, form.statementDay)
  if (!statementDay.ok) {
    return fail(fieldIds.statementDayId, statementDay.message)
  }

  const cleanedIdentifiers: AccountIdentifierInput[] = form.identifiers
    .map((row) => row.value.trim())
    .filter(Boolean)
    .map((value) => ({ value }))

  return {
    ok: true,
    payload: {
      id: account?.id,
      name: trimmedName,
      type: form.type,
      initial_balance_minor: balance.value,
      initial_balance_as_of_utc: asOf.value,
      statement_day: statementDay.value,
      identifiers: cleanedIdentifiers,
    },
  }
}
