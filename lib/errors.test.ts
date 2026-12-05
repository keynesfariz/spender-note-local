import assert from "node:assert/strict"
import { test } from "node:test"

import { getErrorMessage } from "./errors"

test("getErrorMessage extracts non-empty Error messages", () => {
  assert.equal(
    getErrorMessage(new Error("Network timeout"), "Fallback"),
    "Network timeout"
  )
  assert.equal(
    getErrorMessage(new Error("  trimmed error  "), "Fallback"),
    "trimmed error"
  )
})

test("getErrorMessage falls back for empty or whitespace Error messages", () => {
  assert.equal(getErrorMessage(new Error(""), "Fallback"), "Fallback")
  assert.equal(getErrorMessage(new Error("   "), "Fallback"), "Fallback")
})

test("getErrorMessage handles strings", () => {
  assert.equal(getErrorMessage("Bad request", "Fallback"), "Bad request")
  assert.equal(getErrorMessage("  Bad request  ", "Fallback"), "Bad request")
  assert.equal(getErrorMessage("", "Fallback"), "Fallback")
  assert.equal(getErrorMessage("   ", "Fallback"), "Fallback")
})

test("getErrorMessage falls back for null, undefined, and unknown objects", () => {
  assert.equal(getErrorMessage(null, "Fallback"), "Fallback")
  assert.equal(getErrorMessage(undefined, "Fallback"), "Fallback")
  assert.equal(
    getErrorMessage({ message: "Not an Error" }, "Fallback"),
    "Fallback"
  )
  assert.equal(getErrorMessage(404, "Fallback"), "Fallback")
  assert.equal(getErrorMessage(false, "Fallback"), "Fallback")
})
