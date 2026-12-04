import assert from "node:assert/strict"
import { test } from "node:test"

import {
  ACCOUNT_RELATED_QUERY_KEYS,
  invalidateAccountRelatedQueries,
} from "./accounts"

test("invalidateAccountRelatedQueries invalidates all account-dependent query keys", () => {
  const invalidated: unknown[][] = []
  const queryClient = {
    invalidateQueries: async (filters?: { queryKey?: readonly unknown[] }) => {
      if (filters?.queryKey) {
        invalidated.push([...filters.queryKey])
      }
    },
  }

  invalidateAccountRelatedQueries(queryClient)

  assert.deepEqual(invalidated, [
    ["accounts"],
    ["senders"],
    ["spending"],
    ["transactions"],
    ["sync-status"],
  ])
  assert.equal(invalidated.length, ACCOUNT_RELATED_QUERY_KEYS.length)
})
