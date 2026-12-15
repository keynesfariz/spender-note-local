import assert from "node:assert/strict"
import { test } from "node:test"

import { deleteTagsApi } from "./tags"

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
      json: async () => ({ deletedCount: 1 }),
    } as Response
  }) as typeof fetch
  try {
    return await run(calls)
  } finally {
    globalThis.fetch = original
  }
}

test("deleteTagsApi posts tagIds to the bulk endpoint", async () => {
  await withStubbedFetch(async (calls) => {
    const result = await deleteTagsApi(["t1"])
    assert.deepEqual(result, { deletedCount: 1 })
    assert.equal(calls.length, 1)
    assert.equal(calls[0]?.url, "/api/tags/delete")
    assert.equal(calls[0]?.init?.method, "POST")
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
      tagIds: ["t1"],
    })
  })
})
