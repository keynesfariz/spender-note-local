import {
  type AccountIdentifierInput,
  type AccountSummary,
  type AccountType,
} from "@/lib/api/types.generated"
import { getErrorMessage } from "@/lib/errors"
import {
  dateInputToUtcIso,
  getTodayDateString,
  minorToDecimalInput,
  parseDecimalToMinorClient,
  utcToDateInputValue,
} from "@/lib/format"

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

export type AccountFormValidationResult =
  | { ok: true; payload: AccountFormPayload }
  | { ok: false; tab: AccountTab; fieldId: string; message: string }

export function buildAccountFormState(
  account: AccountSummary | null | undefined,
  currency: string,
  timezone: string | null | undefined
): AccountFormState {
  if (account) {
    return {
      activeTab: "details",
      name: account.name,
      type: account.type,
      initialBalance:
        account.initial_balance_minor === null
          ? ""
          : minorToDecimalInput(
              account.initial_balance_minor,
              account.currency || currency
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

export function parseAccountFormPayload(
  form: AccountFormState,
  context: {
    account?: AccountSummary | null
    currency: string
    timezone?: string | null
    fieldIds: AccountFormFieldIds
  }
): AccountFormValidationResult {
  const { account, currency, timezone, fieldIds } = context

  const trimmedName = form.name.trim()
  if (!trimmedName) {
    return {
      ok: false,
      tab: "details",
      fieldId: fieldIds.nameId,
      message: "Account name is required.",
    }
  }

  const cleanedIdentifiers: AccountIdentifierInput[] = []
  for (const row of form.identifiers) {
    const trimmed = row.value.trim()
    if (!trimmed) continue
    cleanedIdentifiers.push({ value: trimmed })
  }

  let initialBalanceMinor: number | null
  if (account && form.initialBalance.trim() === "") {
    initialBalanceMinor = null
  } else {
    try {
      initialBalanceMinor = parseDecimalToMinorClient(
        form.initialBalance,
        account?.currency || currency
      )
    } catch (err) {
      return {
        ok: false,
        tab: "details",
        fieldId: fieldIds.balanceId,
        message: getErrorMessage(err, "Invalid initial balance."),
      }
    }
  }

  let asOfUtc: string | undefined
  try {
    if (
      !account ||
      form.initialBalanceAsOf !==
        utcToDateInputValue(account.initial_balance_as_of_utc, timezone)
    ) {
      asOfUtc = dateInputToUtcIso(form.initialBalanceAsOf, timezone)
    }
  } catch (err) {
    return {
      ok: false,
      tab: "details",
      fieldId: fieldIds.balanceDateId,
      message: getErrorMessage(err, "Invalid date."),
    }
  }

  let parsedStatementDay: number | null = null
  if (form.type === "credit_card" && form.statementDay.trim() !== "") {
    const n = Number(form.statementDay.trim())
    if (!Number.isInteger(n) || n < 1 || n > 31) {
      return {
        ok: false,
        tab: "details",
        fieldId: fieldIds.statementDayId,
        message: "Statement day must be a whole number between 1 and 31.",
      }
    }
    parsedStatementDay = n
  }

  return {
    ok: true,
    payload: {
      id: account?.id,
      name: trimmedName,
      type: form.type,
      initial_balance_minor: initialBalanceMinor,
      initial_balance_as_of_utc: asOfUtc,
      statement_day: parsedStatementDay,
      identifiers: cleanedIdentifiers,
    },
  }
}
