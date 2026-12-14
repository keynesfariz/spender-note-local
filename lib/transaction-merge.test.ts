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

test("getMergeEligibility enforces expense-only, matching currency, and duplicate count/amount rules", () => {
  assert.deepEqual(getMergeEligibility([expense()]), {
    canDuplicate: false,
    duplicateReason: "Select exactly 2 transactions to duplicate merge.",
    canCombine: false,
    combineReason: "Select at least 2 transactions to combine.",
    accountsDiffer: false,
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

  assert.deepEqual(
    getMergeEligibility([expense(), expense({ currency: "EUR" })]),
    {
      canDuplicate: false,
      duplicateReason: "Currencies must match to merge.",
      canCombine: false,
      combineReason: "Currencies must match to combine.",
      accountsDiffer: false,
    }
  )

  const crossAccount = getMergeEligibility([
    expense(),
    expense({ account_id: null }),
  ])
  assert.equal(crossAccount.canCombine, true)
  assert.equal(crossAccount.canDuplicate, true)
  assert.equal(crossAccount.accountsDiffer, true)

  const concreteCrossAccount = getMergeEligibility([
    expense({ account_id: "acct-1" }),
    expense({ account_id: "acct-2" }),
  ])
  assert.equal(concreteCrossAccount.canCombine, true)
  assert.equal(concreteCrossAccount.canDuplicate, true)
  assert.equal(concreteCrossAccount.accountsDiffer, true)

  const threeExpenses = getMergeEligibility([expense(), expense(), expense()])
  assert.equal(threeExpenses.canCombine, true)
  assert.equal(threeExpenses.canDuplicate, false)

  const differentAmounts = getMergeEligibility([
    expense({ amount_minor: 1000 }),
    expense({ amount_minor: 2000, account_id: "acct-2" }),
  ])
  assert.equal(differentAmounts.canCombine, true)
  assert.equal(differentAmounts.canDuplicate, false)
  assert.equal(differentAmounts.accountsDiffer, true)

  const matchingPair = getMergeEligibility([
    expense({ account_id: null }),
    expense({ account_id: null }),
  ])
  assert.equal(matchingPair.canCombine, true)
  assert.equal(matchingPair.canDuplicate, true)
  assert.equal(matchingPair.accountsDiffer, false)
})

