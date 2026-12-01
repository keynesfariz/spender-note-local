import assert from "node:assert/strict"
import { test } from "node:test"

import { getMergeEligibility } from "./transaction-merge"

const expense = (
  overrides: Partial<{
    kind: "expense" | "income" | "transfer"
    currency: string
    account_id: string | null
    amount_minor: number
  }> = {}
) => ({
  kind: "expense" as const,
  currency: "USD",
  account_id: "acct-1",
  amount_minor: 1500,
  ...overrides,
})

test("getMergeEligibility enforces expense-only, matching currency/account, and duplicate count/amount rules", () => {
  assert.deepEqual(getMergeEligibility([expense()]), {
    canDuplicate: false,
    duplicateReason: "Select exactly 2 transactions to duplicate merge.",
    canCombine: false,
    combineReason: "Select at least 2 transactions to combine.",
  })

  assert.equal(
    getMergeEligibility([expense(), expense({ kind: "income" })]).canCombine,
    false
  )
  assert.equal(
    getMergeEligibility([expense(), expense({ kind: "transfer" })])
      .canDuplicate,
    false
  )

  assert.equal(
    getMergeEligibility([expense(), expense({ currency: "EUR" })]).canCombine,
    false
  )
  assert.equal(
    getMergeEligibility([expense(), expense({ account_id: null })]).canCombine,
    false
  )

  const threeExpenses = getMergeEligibility([expense(), expense(), expense()])
  assert.equal(threeExpenses.canCombine, true)
  assert.equal(threeExpenses.canDuplicate, false)

  const differentAmounts = getMergeEligibility([
    expense({ amount_minor: 1000 }),
    expense({ amount_minor: 2000 }),
  ])
  assert.equal(differentAmounts.canCombine, true)
  assert.equal(differentAmounts.canDuplicate, false)

  const matchingPair = getMergeEligibility([
    expense({ account_id: null }),
    expense({ account_id: null }),
  ])
  assert.equal(matchingPair.canCombine, true)
  assert.equal(matchingPair.canDuplicate, true)
})
