import assert from "node:assert/strict"
import { test } from "node:test"

import { deleteCategoriesApi } from "./categories"

type FetchCall = { url: string; init?: RequestInit }

async function withStubbedFetch<T>(
  run: (calls: FetchCall[]) => Promise<T>
): Promise<T> {
  const calls: FetchCall[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    return {
      ok: true,
      status: 200,
      json: async () => ({ deletedCount: 2 }),
    } as Response
  }) as typeof fetch
  try {
    return await run(calls)
  } finally {
    globalThis.fetch = original
  }
}

test("deleteCategoriesApi posts categoryIds and replacement to the bulk endpoint", async () => {
  await withStubbedFetch(async (calls) => {
    const result = await deleteCategoriesApi({
      categoryIds: ["c1", "c2"],
      replaceWithCategory: "Food",
    })
    assert.deepEqual(result, { deletedCount: 2 })
    assert.equal(calls.length, 1)
    assert.equal(calls[0]?.url, "/api/categories/delete")
    assert.equal(calls[0]?.init?.method, "POST")
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
      categoryIds: ["c1", "c2"],
      replaceWithCategory: "Food",
    })
  })
})

test("deleteCategoriesApi omits replacement when not provided", async () => {
  await withStubbedFetch(async (calls) => {
    await deleteCategoriesApi({ categoryIds: ["c1"] })
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
      categoryIds: ["c1"],
    })
  })
})
