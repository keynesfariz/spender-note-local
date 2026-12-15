import assert from "node:assert/strict"
import { test } from "node:test"

import { nextShiftCapture } from "./taxonomy-item-controls"

test("nextShiftCapture applies pointer and space-key shift state", () => {
  assert.equal(nextShiftCapture(false, true, true), true)
  assert.equal(nextShiftCapture(true, false, true), false)
})

test("nextShiftCapture ignores non-space keys and preserves captured shift", () => {
  assert.equal(nextShiftCapture(true, false, false), true)
  assert.equal(nextShiftCapture(false, true, false), false)
})
