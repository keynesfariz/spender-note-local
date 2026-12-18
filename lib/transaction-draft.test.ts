import assert from "node:assert/strict"
import { test } from "node:test"

import type { AccountOption, TransactionListItem } from "./api/types.generated"
import { DEFAULT_NUMBER_FORMAT, type NumberFormatConfig } from "./number-format"
import {
  buildCombinePayload,
  buildInspectorPatch,
  canStartMagicEnrich,
  createCombineDraft,
  createEmptyDraft,
  createInspectorDraft,
  getInspectorBaselineKey,
  shouldSyncInspectorDraft,
  transactionDraftReducer,
  UNASSIGNED_ACCOUNT,
  type InspectorDraftField,
} from "./transaction-draft"

function makeTx(
  overrides: Partial<TransactionListItem> = {}
): TransactionListItem {
  return {
    id: "tx-1",
    kind: "expense",
    remark: " existing ",
    remark_user_edited: true,
    amount_minor: 12300,
    currency: "USD",
    local_amount_minor: 12300,
    local_currency: "USD",
    isForeignCurrency: false,
    category: "Shopping",
    tags: [],
    account_id: null,
    account_name: null,
    occurred_at_utc: "2026-11-24T01:00:00Z",
    note: " ",
    reviewed: 0,
    sourceCount: 1,
    created_at_utc: "2026-11-24T01:00:00Z",
    updated_at_utc: "2026-11-24T01:00:00Z",
    ...overrides,
  } as TransactionListItem
}

const FMT = DEFAULT_NUMBER_FORMAT
const DOT_COMMA: NumberFormatConfig = {
  thousandSeparator: ".",
  decimalSeparator: ",",
}

const txMeta = {
  id: "tx-1",
  currency: "USD",
  isIncome: false,
  receivingCurrency: "JPY",
  localCurrency: "KWD",
}

test("serializes only edited fields and preserves explicit clears", () => {
  const initial = createInspectorDraft(makeTx(), "Asia/Jakarta", FMT)
  assert.equal(
    JSON.stringify(buildInspectorPatch(initial, txMeta, FMT)),
    '{"id":"tx-1"}'
  )

  let state = transactionDraftReducer(initial, {
    type: "edit",
    field: "tags",
    patch: { selectedTagIds: [], draftTagNames: [] },
  })
  state = transactionDraftReducer(state, {
    type: "edit",
    field: "account",
    patch: { accountId: UNASSIGNED_ACCOUNT },
  })
  state = transactionDraftReducer(state, {
    type: "edit",
    field: "note",
    patch: { note: "   " },
  })

  const payload = JSON.parse(
    JSON.stringify(buildInspectorPatch(state, txMeta, FMT))
  )
  assert.deepEqual(payload, {
    id: "tx-1",
    tag_ids: [],
    tag_names: [],
    account_id: null,
    note: null,
  })
})

test("uses receiving currency for income and local currency for conversion", () => {
  const initial = createInspectorDraft(makeTx(), "Asia/Jakarta", FMT)
  const editedAmount = transactionDraftReducer(initial, {
    type: "edit",
    field: "amount",
    patch: { amount: "123" },
  })

  assert.equal(
    buildInspectorPatch(editedAmount, txMeta, FMT).amount_minor,
    12300
  )
  assert.equal(
    buildInspectorPatch(editedAmount, { ...txMeta, isIncome: true }, FMT)
      .amount_minor,
    123
  )

  const converted = transactionDraftReducer(initial, {
    type: "edit",
    field: "conversion",
    patch: { convertToLocalCurrency: true, amount: "123" },
  })
  const patch = buildInspectorPatch(converted, txMeta, FMT)
  assert.equal(patch.amount_minor, 123000)
  assert.equal(patch.convertToLocalCurrency, true)

  assert.throws(
    () =>
      buildInspectorPatch(editedAmount, { ...txMeta, currency: "EUR" }, FMT),
    /currency changed/
  )
})

test("formats and parses inspector amounts with configured separators and requires positive", () => {
  const initial = createInspectorDraft(
    makeTx({ amount_minor: 123456, currency: "USD" }),
    "Asia/Jakarta",
    DOT_COMMA
  )
  assert.equal(initial.amount, "1.234,56")
  const edited = transactionDraftReducer(initial, {
    type: "edit",
    field: "amount",
    patch: { amount: "2.500,75" },
  })
  assert.equal(
    buildInspectorPatch(edited, txMeta, DOT_COMMA).amount_minor,
    250075
  )
  const zero = transactionDraftReducer(initial, {
    type: "edit",
    field: "amount",
    patch: { amount: "0" },
  })
  assert.throws(
    () => buildInspectorPatch(zero, txMeta, DOT_COMMA),
    /greater than zero/
  )
})

test("uses the baseline timezone for edited date and time", () => {
  const initial = createInspectorDraft(makeTx(), "Asia/Jakarta", FMT)
  const sameDate = transactionDraftReducer(initial, {
    type: "edit",
    field: "date",
    patch: {},
  })
  assert.equal(
    buildInspectorPatch(sameDate, txMeta, FMT).occurred_at_utc,
    undefined
  )

  const changedTime = transactionDraftReducer(initial, {
    type: "edit",
    field: "date",
    patch: { time: "07:15" },
  })
  assert.equal(
    buildInspectorPatch(changedTime, txMeta, FMT).occurred_at_utc,
    "2026-11-24T00:15:00Z"
  )

  const missingTime = transactionDraftReducer(initial, {
    type: "edit",
    field: "date",
    patch: { time: "" },
  })
  assert.throws(
    () => buildInspectorPatch(missingTime, txMeta, FMT),
    /Enter the occurred date and time/
  )
})

test("rejects blank remark on expense edit and trims valid remark", () => {
  const initial = createInspectorDraft(makeTx(), "Asia/Jakarta", FMT)
  const blankRemark = transactionDraftReducer(initial, {
    type: "edit",
    field: "remark",
    patch: { remark: "   " },
  })
  assert.throws(
    () => buildInspectorPatch(blankRemark, txMeta, FMT),
    /Remark is required/
  )

  const trimmed = transactionDraftReducer(initial, {
    type: "edit",
    field: "remark",
    patch: { remark: "  Edited Cafe  ", remarkUserEdited: true },
  })
  assert.equal(buildInspectorPatch(trimmed, txMeta, FMT).remark, "Edited Cafe")

  const blankIncome = transactionDraftReducer(initial, {
    type: "edit",
    field: "remark",
    patch: { remark: "  ", remarkUserEdited: false },
  })
  assert.equal(
    buildInspectorPatch(blankIncome, { ...txMeta, isIncome: true }, FMT).remark,
    ""
  )
})

test("magic_apply updates values and edits atomically and clears remarkUserEdited when changed", () => {
  const initial = createInspectorDraft(
    makeTx({
      remark: "My old custom title",
      remark_user_edited: true,
      category: "Other",
      occurred_at_utc: "2026-11-23T05:00:00Z",
      note: "",
    }),
    "Asia/Jakarta",
    FMT
  )

  const afterMagic = transactionDraftReducer(initial, {
    type: "magic_apply",
    preview: {
      remark: "GoFood: Sate Khas Senayan",
      category: "Food",
      note: "Lunch order",
      occurred_at_utc: "2026-11-23T05:14:00Z",
      existing_tags: [],
      draft_tag_names: ["Weekend"],
    },
    knownTags: [],
    timezone: "Asia/Jakarta",
  })

  assert.equal(afterMagic.remark, "GoFood: Sate Khas Senayan")
  assert.equal(afterMagic.remarkUserEdited, false)
  assert.equal(afterMagic.magicChangedFields.has("Remark"), true)
  assert.equal(afterMagic.magicChangedFields.has("Category"), true)
  assert.equal(afterMagic.magicChangedFields.has("Tags"), true)
  assert.ok(afterMagic.magicStatus?.includes("Remark"))

  const expectedEdits: InspectorDraftField[] = [
    "remark",
    "category",
    "date",
    "note",
    "tags",
  ]
  for (const field of expectedEdits) {
    assert.equal(afterMagic.edits.has(field), true, `expected edit ${field}`)
  }

  const patch = buildInspectorPatch(afterMagic, txMeta, FMT)
  assert.equal(patch.remark, "GoFood: Sate Khas Senayan")
  assert.equal(patch.remark_user_edited, false)
  assert.equal(patch.category, "Food")
  assert.deepEqual(patch.tag_names, ["Weekend"])
})

test("magic_apply preserves remarkUserEdited when preview matches current remark", () => {
  const initial = createInspectorDraft(
    makeTx({
      remark: "  GoFood: Sate Khas Senayan ",
      remark_user_edited: true,
      category: "Food",
      occurred_at_utc: "2026-11-23T05:14:00Z",
      note: "",
    }),
    "Asia/Jakarta",
    FMT
  )

  const afterMagic = transactionDraftReducer(initial, {
    type: "magic_apply",
    preview: {
      remark: "GoFood: Sate Khas Senayan",
      category: "Food",
      note: null,
      occurred_at_utc: null,
      existing_tags: [],
      draft_tag_names: [],
    },
    knownTags: [],
    timezone: "Asia/Jakarta",
  })

  assert.equal(afterMagic.remark, "GoFood: Sate Khas Senayan")
  assert.equal(afterMagic.remarkUserEdited, true)
  assert.equal(afterMagic.magicChangedFields.has("Remark"), false)
  assert.equal(afterMagic.edits.size, 0)
  assert.equal(afterMagic.magicStatus, "Magic made no changes.")
})

test("canStartMagicEnrich enforces tag-create concurrency guard", () => {
  const initial = createInspectorDraft(makeTx(), "Asia/Jakarta", FMT)
  assert.equal(canStartMagicEnrich(initial, { isEnriching: false }), true)
  assert.equal(canStartMagicEnrich(initial, { isEnriching: true }), false)

  const pendingTag = transactionDraftReducer(initial, {
    type: "set_tag_create_pending",
    pending: true,
  })
  assert.equal(canStartMagicEnrich(pendingTag, { isEnriching: false }), false)
})

test("shouldSyncInspectorDraft only syncs clean, non-enriching drafts when source key changes", () => {
  const initial = createInspectorDraft(makeTx(), "Asia/Jakarta", FMT)
  const sameKey = getInspectorBaselineKey(
    "2026-11-24T01:00:00Z",
    "Asia/Jakarta",
    FMT
  )
  const updatedKey = getInspectorBaselineKey(
    "2026-11-24T02:00:00Z",
    "Asia/Jakarta",
    FMT
  )
  const tzKey = getInspectorBaselineKey("2026-11-24T01:00:00Z", "UTC", FMT)
  const fmtKey = getInspectorBaselineKey(
    "2026-11-24T01:00:00Z",
    "Asia/Jakarta",
    DOT_COMMA
  )

  assert.equal(
    shouldSyncInspectorDraft(initial, sameKey, { isEnriching: false }),
    false
  )
  assert.equal(
    shouldSyncInspectorDraft(initial, updatedKey, { isEnriching: false }),
    true
  )
  assert.equal(
    shouldSyncInspectorDraft(initial, tzKey, { isEnriching: false }),
    true
  )
  assert.equal(
    shouldSyncInspectorDraft(initial, fmtKey, { isEnriching: false }),
    true
  )
  assert.equal(
    shouldSyncInspectorDraft(initial, updatedKey, { isEnriching: true }),
    false
  )

  const edited = transactionDraftReducer(initial, {
    type: "edit",
    field: "remark",
    patch: { remark: "Unsaved edit" },
  })
  assert.equal(
    shouldSyncInspectorDraft(edited, fmtKey, { isEnriching: false }),
    false
  )
})

test("createCombineDraft and buildCombinePayload sort primary, union tags, and join notes", () => {
  const older = makeTx({
    id: "tx-old",
    remark: "Older",
    occurred_at_utc: "2026-11-20T01:00:00Z",
    note: "first note",
    tags: [
      { id: "t1", name: "Shared" },
      { id: "t2", name: "OldOnly" },
    ],
  })
  const newer = makeTx({
    id: "tx-new",
    remark: "Newer Primary",
    occurred_at_utc: "2026-11-24T01:00:00Z",
    note: "second note",
    account_id: "acct-1",
    tags: [{ id: "t1", name: "Shared" }],
  })

  const draft = createCombineDraft([older, newer], "Asia/Jakarta")
  assert.equal(draft.remark, "Newer Primary")
  assert.equal(draft.accountId, "acct-1")
  assert.deepEqual(draft.selectedTagIds, ["t1", "t2"])
  assert.equal(draft.note, "second note / first note")

  const payload = buildCombinePayload(
    draft,
    ["tx-old", "tx-new"],
    "Asia/Jakarta"
  )
  assert.equal(payload.remark, "Newer Primary")
  assert.equal(payload.account_id, "acct-1")
  assert.deepEqual(payload.tag_ids, ["t1", "t2"])
  assert.equal(payload.occurred_at_utc, "2026-11-24T01:00:00Z")
  assert.equal(payload.note, "second note / first note")
  assert.equal("expectedUpdatedAt" in payload, false)

  const expectedUpdatedAt = {
    "tx-old": "2026-11-24T03:00:00Z",
    "tx-new": "2026-11-24T04:00:00Z",
  }
  const payloadWithExpected = buildCombinePayload(
    draft,
    ["tx-old", "tx-new"],
    "Asia/Jakarta",
    expectedUpdatedAt
  )
  assert.deepEqual(payloadWithExpected.expectedUpdatedAt, expectedUpdatedAt)
  assert.equal(payloadWithExpected.remark, "Newer Primary")
  assert.deepEqual(payloadWithExpected.transactionIds, ["tx-old", "tx-new"])
})

const combineAccounts: AccountOption[] = [
  {
    id: "acct-a",
    name: "Confirmed A",
    type: "bank",
    currency: "USD",
    status: "confirmed",
  },
  {
    id: "acct-b",
    name: "Provisional B",
    type: "bank",
    currency: "USD",
    status: "provisional",
  },
  {
    id: "acct-c",
    name: "Confirmed C",
    type: "bank",
    currency: "USD",
    status: "confirmed",
  },
]

function combineTx(
  id: string,
  accountId: string | null,
  occurredAtUtc: string
): TransactionListItem {
  return makeTx({ id, account_id: accountId, occurred_at_utc: occurredAtUtc })
}

test("createCombineDraft pre-fills the sole distinct confirmed account", () => {
  const provisionalPrimary = combineTx(
    "tx-prov",
    "acct-b",
    "2026-11-25T01:00:00Z"
  )
  const confirmedOlder = combineTx("tx-conf", "acct-a", "2026-11-20T01:00:00Z")
  assert.equal(
    createCombineDraft(
      [provisionalPrimary, confirmedOlder],
      "Asia/Jakarta",
      combineAccounts
    ).accountId,
    "acct-a"
  )

  const repeatedConfirmed = [
    combineTx("tx-a1", "acct-a", "2026-11-20T01:00:00Z"),
    combineTx("tx-a2", "acct-a", "2026-11-21T01:00:00Z"),
    combineTx("tx-b", "acct-b", "2026-11-25T01:00:00Z"),
  ]
  assert.equal(
    createCombineDraft(repeatedConfirmed, "Asia/Jakarta", combineAccounts)
      .accountId,
    "acct-a"
  )
})

test("createCombineDraft falls back to primary account without one confirmed account", () => {
  const twoConfirmed = [
    combineTx("tx-a", "acct-a", "2026-11-20T01:00:00Z"),
    combineTx("tx-c", "acct-c", "2026-11-25T01:00:00Z"),
  ]
  assert.equal(
    createCombineDraft(twoConfirmed, "Asia/Jakarta", combineAccounts).accountId,
    "acct-c"
  )

  const noConfirmed = [
    combineTx("tx-b", "acct-b", "2026-11-20T01:00:00Z"),
    combineTx("tx-none", null, "2026-11-25T01:00:00Z"),
  ]
  assert.equal(
    createCombineDraft(noConfirmed, "Asia/Jakarta", combineAccounts).accountId,
    null
  )
})

test("transactionDraftReducer reset_combine forwards accounts to createCombineDraft", () => {
  const initial = createEmptyDraft()
  const rows = [
    combineTx("tx-prov", "acct-b", "2026-11-25T01:00:00Z"),
    combineTx("tx-conf", "acct-a", "2026-11-20T01:00:00Z"),
  ]
  const draft = transactionDraftReducer(initial, {
    type: "reset_combine",
    transactions: rows,
    timezone: "Asia/Jakarta",
    accounts: combineAccounts,
  })
  assert.equal(draft.accountId, "acct-a")
})
