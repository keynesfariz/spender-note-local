import assert from "node:assert/strict"
import { beforeEach, test } from "node:test"

import {
  useManualImportStore,
  type ManualImportParseContext,
} from "./manual-import-store"

const parseContext: ManualImportParseContext = {
  defaultCurrency: "USD",
  timezone: "UTC",
  categories: ["Food", "Other"],
  tags: ["Work"],
}

const VALID_JSON = JSON.stringify({
  transactions: [
    {
      kind: "expense",
      amount: 12.5,
      currency: "USD",
      remark: "Coffee",
      occurred_at: "2026-11-24T09:00:00",
      category: "Food",
      tags: ["Work"],
    },
    {
      kind: "income",
      amount: 100,
      currency: "USD",
      remark: "Refund",
      occurred_at: "2026-11-24T10:00:00",
      category: "Other",
      tags: [],
    },
  ],
})

beforeEach(() => {
  useManualImportStore.getState().startOver()
  useManualImportStore.getState().setSelectedAccountId("")
})

test("setSelectedAccountId updates account and resets confirmCurrencyMismatch", () => {
  const store = useManualImportStore.getState()
  store.setConfirmCurrencyMismatch(true)
  assert.equal(useManualImportStore.getState().confirmCurrencyMismatch, true)

  store.setSelectedAccountId("acct-1")
  const next = useManualImportStore.getState()
  assert.equal(next.selectedAccountId, "acct-1")
  assert.equal(next.confirmCurrencyMismatch, false)
})

test("validateAndPreview advances to step 3 on valid JSON and stays on step 2 on invalid JSON", () => {
  const store = useManualImportStore.getState()
  store.setStep(2)

  store.validateAndPreview("{not-json", parseContext)
  let state = useManualImportStore.getState()
  assert.equal(state.requestedStep, 2)
  assert.ok(state.validation?.result.error)

  store.setPreviewFilter("attention")
  store.toggleRowSelection(0, false)
  store.validateAndPreview(VALID_JSON, parseContext)

  state = useManualImportStore.getState()
  assert.equal(state.requestedStep, 3)
  assert.equal(state.validation?.result.error, undefined)
  assert.equal(state.validation?.result.rows.length, 2)
  assert.equal(state.previewFilter, "all")
  assert.equal(state.deselectedIndices.size, 0)
})

test("file read lifecycle enforces revision guards and auto-advances on valid file", () => {
  const store = useManualImportStore.getState()
  store.setStep(2)

  const rev1 = store.startFileRead("first.json")
  assert.equal(useManualImportStore.getState().isReadingFile, true)
  assert.equal(useManualImportStore.getState().uploadedFileName, "first.json")

  const rev2 = store.startFileRead("second.json")
  // Stale revision should be ignored
  store.failFileRead(rev1, "stale error")
  assert.equal(useManualImportStore.getState().isReadingFile, true)
  assert.equal(useManualImportStore.getState().fileError, "")
  assert.equal(store.finishFileRead(rev1, VALID_JSON, parseContext), false)

  // Empty file reports error
  assert.equal(store.finishFileRead(rev2, "   ", parseContext), true)
  assert.equal(
    useManualImportStore.getState().fileError,
    "The JSON file is empty."
  )
  assert.equal(useManualImportStore.getState().isReadingFile, false)

  // Valid file parses and advances to step 3
  const rev3 = store.startFileRead("valid.json")
  assert.equal(store.finishFileRead(rev3, VALID_JSON, parseContext), true)
  const state = useManualImportStore.getState()
  assert.equal(state.requestedStep, 3)
  assert.equal(state.validation?.result.rows.length, 2)
  assert.equal(state.isReadingFile, false)
})

test("toggleRowSelection and toggleAllVisibleValid update deselectedIndices", () => {
  const store = useManualImportStore.getState()

  store.toggleRowSelection(1, false)
  assert.equal(useManualImportStore.getState().deselectedIndices.has(1), true)

  store.toggleRowSelection(1, true)
  assert.equal(useManualImportStore.getState().deselectedIndices.has(1), false)

  store.toggleAllVisibleValid([0, 1, 2], false)
  assert.deepEqual(
    [...useManualImportStore.getState().deselectedIndices].sort(),
    [0, 1, 2]
  )

  store.toggleAllVisibleValid([0, 2], true)
  assert.deepEqual([...useManualImportStore.getState().deselectedIndices], [1])
})

test("onImportSuccess clears draft payload and startOver resets wizard to step 1", () => {
  const store = useManualImportStore.getState()
  store.setSelectedAccountId("acct-1")
  store.setCustomInstructions("Ignore fees")
  store.setHasCopiedPrompt(true)
  store.validateAndPreview(VALID_JSON, parseContext)
  store.toggleRowSelection(0, false)

  store.onImportSuccess()
  let state = useManualImportStore.getState()
  assert.equal(state.rawJson, "")
  assert.equal(state.validation, null)
  assert.equal(state.deselectedIndices.size, 0)
  assert.equal(state.selectedAccountId, "acct-1")

  store.startOver()
  state = useManualImportStore.getState()
  assert.equal(state.requestedStep, 1)
  assert.equal(state.customInstructions, "")
  assert.equal(state.hasCopiedPrompt, false)
  assert.equal(state.confirmCurrencyMismatch, false)
})
