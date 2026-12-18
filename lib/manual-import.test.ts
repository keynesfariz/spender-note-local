import assert from "node:assert/strict"
import { test } from "node:test"

import { buildManualImportPrompt, parseManualImportJson } from "./manual-import"

test("buildManualImportPrompt includes account, locale, categories, tags, custom instructions, and valid JSON example", () => {
  const prompt = buildManualImportPrompt({
    accountName: "BCA Debit",
    accountType: "debit_card",
    currency: "IDR",
    timezone: "Asia/Jakarta",
    categories: ["Food", "Transport", "Other"],
    tags: ["work", "coffee"],
    customInstructions: "Ignore any transactions labelled 'cash cow'.",
  })

  assert.ok(prompt.includes("BCA Debit (debit_card)"))
  assert.ok(prompt.includes("IDR"))
  assert.ok(prompt.includes("Asia/Jakarta"))
  assert.ok(prompt.includes("Food, Transport, Other"))
  assert.ok(prompt.includes("work, coffee"))
  assert.ok(prompt.includes("Ignore any transactions labelled 'cash cow'."))

  const fenceMatch = prompt.match(/```json\n([\s\S]*?)\n```/)
  assert.ok(fenceMatch !== null)
  const parsedExample = parseManualImportJson(fenceMatch[1], {
    defaultCurrency: "IDR",
    timezone: "Asia/Jakarta",
    categories: ["Food & Drink", "Other"],
    tags: ["coffee"],
  })
  assert.equal(parsedExample.error, undefined)
  assert.equal(parsedExample.rows.length, 2)
  assert.equal(
    parsedExample.rows.every((r) => r.valid),
    true
  )
})

test("parseManualImportJson strips markdown fences, matches categories/tags case-insensitively, and normalizes date-only timestamps", () => {
  const fenced = [
    "```json",
    JSON.stringify({
      transactions: [
        {
          date: "2026-11-15",
          amount: 45000,
          kind: "expense",
          remark: "Kopi Kenangan",
          category: "Dining Out",
          tags: ["Work", "invented-tag"],
          note: "Team coffee",
        },
      ],
    }),
    "```",
  ].join("\n")

  const result = parseManualImportJson(fenced, {
    defaultCurrency: "IDR",
    timezone: "Asia/Jakarta",
    categories: ["Food", "Transport", "Other"],
    tags: ["work", "reimbursable"],
  })
  assert.equal(result.error, undefined)
  assert.equal(result.rows.length, 1)

  const row = result.rows[0]
  assert.equal(row.valid, true)
  assert.equal(row.resolvedCategory, "Other")
  assert.equal(row.categoryMatched, false)
  assert.deepEqual(row.matchedTags, ["work"])
  assert.deepEqual(row.droppedTags, ["invented-tag"])
  assert.equal(row.occurredAtUtc, "2026-11-15T05:00:00Z")
  assert.equal(row.amountMinor, 45000)
})

test("parseManualImportJson flags invalid rows while keeping valid rows selectable", () => {
  const payload = JSON.stringify([
    { date: "2026-11-15", amount: 10000, kind: "expense", remark: "A" },
    { date: "2026-11-15", amount: 0, kind: "expense", remark: "Bad Amount" },
    {
      date: "2026-11-15",
      amount: 20000,
      kind: "transfer",
      remark: "Bad Kind",
    },
    { date: "2026-11-15", amount: 30000, kind: "income", remark: "Salary" },
    {
      date: "2026-11-15",
      amount: 15000,
      kind: "expense",
      merchant: "Legacy Alias",
    },
    { date: "2026-11-15", amount: 25000, kind: "income" },
  ])

  const result = parseManualImportJson(payload, {
    defaultCurrency: "IDR",
    timezone: "Asia/Jakarta",
    categories: ["Food", "Transport", "Other"],
    tags: ["work", "reimbursable"],
  })
  assert.equal(result.error, undefined)
  assert.equal(result.rows.length, 6)
  assert.equal(result.rows.filter((r) => r.valid).length, 3)
  assert.equal(result.rows[1].valid, false)
  assert.equal(result.rows[2].valid, false)
  assert.equal(result.rows[4].valid, false)
  assert.match(result.rows[4].error ?? "", /Remark is required/)
  assert.equal(result.rows[5].valid, true)
  assert.equal(result.rows[5].remark, "Income")
})

test("parseManualImportJson returns a top-level error on invalid JSON syntax", () => {
  const result = parseManualImportJson("{not valid json", {
    defaultCurrency: "IDR",
    timezone: "Asia/Jakarta",
    categories: ["Other"],
    tags: [],
  })
  assert.equal(result.rows.length, 0)
  assert.ok(result.error?.includes("Invalid JSON syntax"))
})

test("parseManualImportJson parses string amounts with Space+Dot separators and plain JSON numbers", () => {
  const payload = JSON.stringify([
    { date: "2026-11-15", amount: "10 000", kind: "expense", remark: "Lunch" },
    { date: "2026-11-15", amount: 10000, kind: "expense", remark: "Dinner" },
  ])

  const result = parseManualImportJson(payload, {
    defaultCurrency: "IDR",
    timezone: "Asia/Jakarta",
    categories: ["Other"],
    tags: [],
    numberFormat: { thousandSeparator: " ", decimalSeparator: "." },
  })

  assert.equal(result.error, undefined)
  assert.equal(result.rows.length, 2)
  assert.equal(result.rows[0].valid, true)
  assert.equal(result.rows[0].amountMinor, 10000)
  assert.equal(result.rows[1].valid, true)
  assert.equal(result.rows[1].amountMinor, 10000)
})

test("parseManualImportJson parses Dot+Comma string amounts while keeping JSON numbers dot-decimal", () => {
  const payload = JSON.stringify([
    {
      date: "2026-11-15",
      amount: "12,50",
      currency: "USD",
      kind: "expense",
      remark: "Coffee",
    },
    {
      date: "2026-11-15",
      amount: "$1.234,50",
      currency: "USD",
      kind: "expense",
      remark: "Flight",
    },
    {
      date: "2026-11-15",
      amount: 12.5,
      currency: "USD",
      kind: "expense",
      remark: "Book",
    },
  ])

  const result = parseManualImportJson(payload, {
    defaultCurrency: "USD",
    timezone: "UTC",
    categories: ["Other"],
    tags: [],
    numberFormat: { thousandSeparator: ".", decimalSeparator: "," },
  })

  assert.equal(result.error, undefined)
  assert.equal(result.rows.length, 3)
  assert.equal(result.rows[0].valid, true)
  assert.equal(result.rows[0].amountMinor, 1250)
  assert.equal(result.rows[1].valid, true)
  assert.equal(result.rows[1].amountMinor, 123450)
  assert.equal(result.rows[2].valid, true)
  assert.equal(result.rows[2].amountMinor, 1250)
})

test("parseManualImportJson records per-row validation errors for invalid amount strings without throwing", () => {
  const payload = JSON.stringify([
    {
      date: "2026-11-15",
      amount: "abc",
      currency: "USD",
      kind: "expense",
      remark: "Garbage",
    },
    {
      date: "2026-11-15",
      amount: "12.345",
      currency: "USD",
      kind: "expense",
      remark: "Too many decimals",
    },
    {
      date: "2026-11-15",
      amount: "12.50",
      currency: "USD",
      kind: "expense",
      remark: "Valid row",
    },
  ])

  const result = parseManualImportJson(payload, {
    defaultCurrency: "USD",
    timezone: "UTC",
    categories: ["Other"],
    tags: [],
    numberFormat: { thousandSeparator: ",", decimalSeparator: "." },
  })

  assert.equal(result.error, undefined)
  assert.equal(result.rows.length, 3)
  assert.equal(result.rows[0].valid, false)
  assert.equal(result.rows[0].amountMinor, 0)
  assert.match(result.rows[0].error ?? "", /Amount must be greater than zero/)
  assert.equal(result.rows[1].valid, false)
  assert.equal(result.rows[1].amountMinor, 0)
  assert.match(result.rows[1].error ?? "", /Amount must be greater than zero/)
  assert.equal(result.rows[2].valid, true)
  assert.equal(result.rows[2].amountMinor, 1250)
})
