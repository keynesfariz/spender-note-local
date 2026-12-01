import assert from "node:assert/strict"
import { test } from "node:test"

import {
  buildLedgerParams,
  getLedgerFreshness,
  getRelativeLedgerRefetchInterval,
} from "./transaction-ledger"

test("buildLedgerParams derives range flags and normalizes sentinel filter values", () => {
  const relative = buildLedgerParams({
    from: null,
    to: null,
    range: null,
    search: "  coffee  ",
    category: "",
    tag: "t1",
    accountId: "all",
    source: "all",
    unreviewed: false,
  })
  assert.equal(relative.isAllDates, false)
  assert.equal(relative.isRelativeRange, true)
  assert.equal(relative.ledgerParams.ledgerRange, "dates")
  assert.equal(relative.ledgerParams.search, "coffee")
  assert.equal(relative.ledgerParams.accountId, undefined)
  assert.equal(relative.ledgerParams.sourceType, undefined)
  assert.equal(relative.ledgerParams.tag, "t1")

  const bounded = buildLedgerParams({
    from: "2026-11-01",
    to: "2026-11-30",
    range: null,
    search: "",
    category: "Food",
    tag: "",
    accountId: "acct-1",
    source: "manual",
    unreviewed: false,
  })
  assert.equal(bounded.isAllDates, false)
  assert.equal(bounded.isRelativeRange, false)
  assert.equal(bounded.ledgerParams.ledgerRange, "dates")
  assert.equal(bounded.ledgerParams.startDate, "2026-11-01")
  assert.equal(bounded.ledgerParams.endDate, "2026-11-30")
  assert.equal(bounded.ledgerParams.category, "Food")

  const allDates = buildLedgerParams({
    from: "2026-11-01",
    to: "2026-11-30",
    range: "all",
    search: "   ",
    category: "Food",
    tag: "",
    accountId: "acct-1",
    source: "gmail",
    unreviewed: true,
  })
  assert.equal(allDates.isAllDates, true)
  assert.equal(allDates.isRelativeRange, false)
  assert.equal(allDates.ledgerParams.ledgerRange, "all")
  assert.equal(allDates.ledgerParams.startDate, undefined)
  assert.equal(allDates.ledgerParams.endDate, undefined)
  assert.equal(allDates.ledgerParams.accountId, "acct-1")
  assert.equal(allDates.ledgerParams.sourceType, "gmail")
  assert.equal(allDates.ledgerParams.unreviewedOnly, true)
})

test("getRelativeLedgerRefetchInterval clamps to 1s and stops on error or missing boundary", () => {
  assert.equal(getRelativeLedgerRefetchInterval(undefined, "success", 0), false)
  assert.equal(
    getRelativeLedgerRefetchInterval("2026-12-01T00:00:00Z", "error", 0),
    false
  )
  const boundaryMs = Date.parse("2026-12-01T00:00:00Z")
  assert.equal(
    getRelativeLedgerRefetchInterval(
      "2026-12-01T00:00:00Z",
      "success",
      boundaryMs - 5_000
    ),
    5_000
  )
  assert.equal(
    getRelativeLedgerRefetchInterval(
      "2026-12-01T00:00:00Z",
      "success",
      boundaryMs + 500
    ),
    1_000
  )
})

test("getLedgerFreshness flags expired relative ledgers and timezone mismatches", () => {
  const boundaryMs = Date.parse("2026-12-01T00:00:00Z")

  const fresh = getLedgerFreshness({
    isRelativeRange: true,
    ledger: {
      configured: true,
      timezone: "Asia/Jakarta",
      nextDayUtc: "2026-12-02T00:00:00Z",
    },
    mountedAt: boundaryMs,
    timezone: "Asia/Jakarta",
  })
  assert.equal(fresh.ledgerExpired, false)
  assert.equal(fresh.localeMismatch, false)
  assert.equal(fresh.displayLedger, true)

  const expired = getLedgerFreshness({
    isRelativeRange: true,
    ledger: {
      configured: true,
      timezone: "Asia/Jakarta",
      nextDayUtc: "2026-12-01T00:00:00Z",
    },
    mountedAt: boundaryMs,
    timezone: "Asia/Jakarta",
  })
  assert.equal(expired.ledgerExpired, true)
  assert.equal(expired.localeMismatch, false)
  assert.equal(expired.displayLedger, false)

  const nonRelativePastBoundary = getLedgerFreshness({
    isRelativeRange: false,
    ledger: {
      configured: true,
      timezone: "Asia/Jakarta",
      nextDayUtc: "2026-12-01T00:00:00Z",
    },
    mountedAt: boundaryMs,
    timezone: "Asia/Jakarta",
  })
  assert.equal(nonRelativePastBoundary.ledgerExpired, false)
  assert.equal(nonRelativePastBoundary.displayLedger, true)

  const mismatch = getLedgerFreshness({
    isRelativeRange: false,
    ledger: {
      configured: true,
      timezone: "UTC",
      nextDayUtc: "2026-12-02T00:00:00Z",
    },
    mountedAt: boundaryMs,
    timezone: "Asia/Jakarta",
  })
  assert.equal(mismatch.ledgerExpired, false)
  assert.equal(mismatch.localeMismatch, true)
  assert.equal(mismatch.displayLedger, false)
})
