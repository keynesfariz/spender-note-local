import assert from "node:assert/strict"
import { test } from "node:test"

import type { AccountSummary } from "@/lib/api/types.generated"
import {
  DEFAULT_NUMBER_FORMAT,
  type NumberFormatConfig,
} from "@/lib/number-format"
import {
  buildAccountFormState,
  parseAccountFormPayload,
  type AccountFormFieldIds,
} from "./account-form"

const DOT_COMMA: NumberFormatConfig = {
  thousandSeparator: ".",
  decimalSeparator: ",",
}

const FIELD_IDS: AccountFormFieldIds = {
  nameId: "form-name",
  balanceId: "form-balance",
  balanceDateId: "form-balance-date",
  statementDayId: "form-statement-day",
}

function makeAccount(overrides: Partial<AccountSummary> = {}): AccountSummary {
  return {
    id: "acc-1",
    name: "BCA Debit",
    type: "debit_card",
    currency: "IDR",
    initial_balance_minor: 500000,
    initial_balance_as_of_utc: "2026-01-15T00:00:00.000Z",
    statement_day: null,
    type_locked: false,
    identifiers: [
      { id: "id-1", value: "1234" },
      { id: "id-2", value: "BCA-99" },
    ],
    latest_reconciliation: null,
    current_balance_minor: 500000,
    ...overrides,
  } as AccountSummary
}

test("buildAccountFormState initializes defaults for a new account", () => {
  const state = buildAccountFormState(null, "USD", "UTC", DEFAULT_NUMBER_FORMAT)
  assert.equal(state.activeTab, "details")
  assert.equal(state.name, "")
  assert.equal(state.type, "debit_card")
  assert.equal(state.initialBalance, "0")
  assert.match(state.initialBalanceAsOf, /^\d{4}-\d{2}-\d{2}$/)
  assert.equal(state.statementDay, "")
  assert.deepEqual(state.identifiers, [])
  assert.equal(state.formError, null)
})

test("buildAccountFormState populates fields from an existing account", () => {
  const account = makeAccount({
    name: "Jenius Visa",
    type: "credit_card",
    currency: "USD",
    initial_balance_minor: 12550,
    initial_balance_as_of_utc: "2026-03-10T00:00:00.000Z",
    statement_day: 22,
  })
  const state = buildAccountFormState(
    account,
    "IDR",
    "UTC",
    DEFAULT_NUMBER_FORMAT
  )
  assert.equal(state.activeTab, "details")
  assert.equal(state.name, "Jenius Visa")
  assert.equal(state.type, "credit_card")
  assert.equal(state.initialBalance, "125.50")
  assert.equal(state.initialBalanceAsOf, "2026-03-10")
  assert.equal(state.statementDay, "22")
  assert.deepEqual(state.identifiers, [
    { key: "id-1", value: "1234" },
    { key: "id-2", value: "BCA-99" },
  ])
  assert.equal(state.formError, null)
})

test("buildAccountFormState maps null initial_balance_minor to empty string", () => {
  const account = makeAccount({ initial_balance_minor: null })
  const state = buildAccountFormState(
    account,
    "IDR",
    "UTC",
    DEFAULT_NUMBER_FORMAT
  )
  assert.equal(state.initialBalance, "")
})

test("parseAccountFormPayload builds a valid create payload and trims identifiers", () => {
  const result = parseAccountFormPayload(
    {
      activeTab: "identifiers",
      name: "  GoPay  ",
      type: "digital_wallet",
      initialBalance: "42.50",
      initialBalanceAsOf: "2026-04-01",
      statementDay: "15",
      identifiers: [
        { key: "k1", value: "  GoPay Coins  " },
        { key: "k2", value: "   " },
        { key: "k3", value: "08123" },
      ],
      formError: null,
    },
    {
      currency: "USD",
      timezone: "UTC",
      fieldIds: FIELD_IDS,
      numberFormat: DEFAULT_NUMBER_FORMAT,
    }
  )

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(result.payload, {
    id: undefined,
    name: "GoPay",
    type: "digital_wallet",
    initial_balance_minor: 4250,
    initial_balance_as_of_utc: "2026-04-01T00:00:00Z",
    statement_day: null,
    identifiers: [{ value: "GoPay Coins" }, { value: "08123" }],
  })
})

test("parseAccountFormPayload allows blank initial balance and omits unchanged as-of date on edit", () => {
  const account = makeAccount({
    initial_balance_as_of_utc: "2026-01-15T00:00:00.000Z",
  })
  const result = parseAccountFormPayload(
    {
      activeTab: "details",
      name: "BCA Debit",
      type: "debit_card",
      initialBalance: "   ",
      initialBalanceAsOf: "2026-01-15",
      statementDay: "",
      identifiers: [],
      formError: null,
    },
    {
      account,
      currency: "IDR",
      timezone: "UTC",
      fieldIds: FIELD_IDS,
      numberFormat: DEFAULT_NUMBER_FORMAT,
    }
  )

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.payload.id, "acc-1")
  assert.equal(result.payload.initial_balance_minor, null)
  assert.equal(result.payload.initial_balance_as_of_utc, undefined)
})

test("parseAccountFormPayload includes as-of date on edit when changed", () => {
  const account = makeAccount({
    initial_balance_as_of_utc: "2026-01-15T00:00:00.000Z",
  })
  const result = parseAccountFormPayload(
    {
      activeTab: "details",
      name: "BCA Debit",
      type: "debit_card",
      initialBalance: "1000",
      initialBalanceAsOf: "2026-02-01",
      statementDay: "",
      identifiers: [],
      formError: null,
    },
    {
      account,
      currency: "IDR",
      timezone: "UTC",
      fieldIds: FIELD_IDS,
      numberFormat: DEFAULT_NUMBER_FORMAT,
    }
  )

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.payload.initial_balance_as_of_utc, "2026-02-01T00:00:00Z")
})

test("parseAccountFormPayload validates required name", () => {
  const result = parseAccountFormPayload(
    {
      activeTab: "identifiers",
      name: "   ",
      type: "debit_card",
      initialBalance: "0",
      initialBalanceAsOf: "2026-04-01",
      statementDay: "",
      identifiers: [],
      formError: null,
    },
    {
      currency: "USD",
      timezone: "UTC",
      fieldIds: FIELD_IDS,
      numberFormat: DEFAULT_NUMBER_FORMAT,
    }
  )

  assert.deepEqual(result, {
    ok: false,
    tab: "details",
    fieldId: FIELD_IDS.nameId,
    message: "Account name is required.",
  })
})

test("parseAccountFormPayload validates initial balance and as-of date", () => {
  const badBalance = parseAccountFormPayload(
    {
      activeTab: "details",
      name: "Checking",
      type: "debit_card",
      initialBalance: "not-a-number",
      initialBalanceAsOf: "2026-04-01",
      statementDay: "",
      identifiers: [],
      formError: null,
    },
    {
      currency: "USD",
      timezone: "UTC",
      fieldIds: FIELD_IDS,
      numberFormat: DEFAULT_NUMBER_FORMAT,
    }
  )
  assert.equal(badBalance.ok, false)
  if (!badBalance.ok) {
    assert.equal(badBalance.tab, "details")
    assert.equal(badBalance.fieldId, FIELD_IDS.balanceId)
  }

  const badDate = parseAccountFormPayload(
    {
      activeTab: "details",
      name: "Checking",
      type: "debit_card",
      initialBalance: "10",
      initialBalanceAsOf: "not-a-date",
      statementDay: "",
      identifiers: [],
      formError: null,
    },
    {
      currency: "USD",
      timezone: "UTC",
      fieldIds: FIELD_IDS,
      numberFormat: DEFAULT_NUMBER_FORMAT,
    }
  )
  assert.equal(badDate.ok, false)
  if (!badDate.ok) {
    assert.equal(badDate.tab, "details")
    assert.equal(badDate.fieldId, FIELD_IDS.balanceDateId)
  }
})

test("parseAccountFormPayload validates credit card statement day range and integer constraint", () => {
  const valid = parseAccountFormPayload(
    {
      activeTab: "details",
      name: "Visa",
      type: "credit_card",
      initialBalance: "0",
      initialBalanceAsOf: "2026-04-01",
      statementDay: "22",
      identifiers: [],
      formError: null,
    },
    {
      currency: "USD",
      timezone: "UTC",
      fieldIds: FIELD_IDS,
      numberFormat: DEFAULT_NUMBER_FORMAT,
    }
  )
  assert.equal(valid.ok, true)
  if (valid.ok) {
    assert.equal(valid.payload.statement_day, 22)
  }

  for (const invalidDay of ["0", "32", "15.5", "abc"]) {
    const res = parseAccountFormPayload(
      {
        activeTab: "details",
        name: "Visa",
        type: "credit_card",
        initialBalance: "0",
        initialBalanceAsOf: "2026-04-01",
        statementDay: invalidDay,
        identifiers: [],
        formError: null,
      },
      {
        currency: "USD",
        timezone: "UTC",
        fieldIds: FIELD_IDS,
        numberFormat: DEFAULT_NUMBER_FORMAT,
      }
    )
    assert.deepEqual(res, {
      ok: false,
      tab: "details",
      fieldId: FIELD_IDS.statementDayId,
      message: "Statement day must be a whole number between 1 and 31.",
    })
  }
})

test("account form supports custom separators and signed negative balances", () => {
  const account = makeAccount({
    currency: "USD",
    initial_balance_minor: -123456,
  })
  const state = buildAccountFormState(account, "USD", "UTC", DOT_COMMA)
  assert.equal(state.initialBalance, "-1.234,56")

  const parsed = parseAccountFormPayload(
    { ...state, initialBalance: "-2.500,50" },
    {
      account,
      currency: "USD",
      timezone: "UTC",
      fieldIds: FIELD_IDS,
      numberFormat: DOT_COMMA,
    }
  )
  assert.equal(parsed.ok, true)
  if (parsed.ok) {
    assert.equal(parsed.payload.initial_balance_minor, -250050)
  }
})
