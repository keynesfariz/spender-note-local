import assert from "node:assert/strict"
import test from "node:test"

import {
  getTagBreakdownHref,
  type BuildTransactionsHref,
} from "./breakdown-panels"

const buildHref: BuildTransactionsHref = (overrides) => {
  const params = new URLSearchParams({ from: "2026-11-01", to: "2026-11-30" })
  if (overrides?.tag) params.set("tag", overrides.tag)
  return `/transactions?${params.toString()}`
}

test("getTagBreakdownHref passes untagged sentinel for synthetic untagged row", () => {
  assert.equal(
    getTagBreakdownHref({ key: "untagged" }, buildHref),
    "/transactions?from=2026-11-01&to=2026-11-30&tag=__untagged__"
  )
})

test("getTagBreakdownHref passes tag UUID for real tag rows", () => {
  assert.equal(
    getTagBreakdownHref({ key: "tag-uuid-123" }, buildHref),
    "/transactions?from=2026-11-01&to=2026-11-30&tag=tag-uuid-123"
  )
})
