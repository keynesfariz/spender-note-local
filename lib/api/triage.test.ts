import assert from "node:assert/strict"
import test from "node:test"
import { buildTriageSearchParams } from "./triage"

test("buildTriageSearchParams merges base entries and omits falsy params", () => {
  const sp = buildTriageSearchParams(
    { senderEmail: "bank@example.com", search: "", page: 2, pageSize: 0 },
    { view: "summary" }
  )
  assert.equal(
    sp.toString(),
    "view=summary&senderEmail=bank%40example.com&page=2"
  )
})

test("buildTriageSearchParams handles undefined params cleanly", () => {
  assert.equal(buildTriageSearchParams().toString(), "")
  assert.equal(
    buildTriageSearchParams(undefined, { view: "summary" }).toString(),
    "view=summary"
  )
})
