import assert from "node:assert/strict"
import { test } from "node:test"

import { dateTimeInputToUtcIso, utcToTimeInputValue } from "./format"

test("time inputs can preserve local seconds across a date edit", () => {
  const timestamp = "1900-01-01T00:00:00Z"
  const timezone = "Asia/Jakarta"
  assert.equal(utcToTimeInputValue(timestamp, timezone), "07:07")
  const timeWithSeconds = utcToTimeInputValue(timestamp, timezone, true)
  assert.equal(timeWithSeconds, "07:07:12")
  assert.equal(
    dateTimeInputToUtcIso("1900-01-02", timeWithSeconds, timezone),
    "1900-01-02T00:00:00Z"
  )
})
