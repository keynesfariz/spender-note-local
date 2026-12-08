import assert from "node:assert/strict"
import { test } from "node:test"
import { QueryClient } from "@tanstack/react-query"

import {
  assistantThreadQuery,
  assistantThreadQueryKey,
  assistantThreadsQuery,
  assistantThreadsQueryKey,
  createAssistantThreadMutation,
  deleteAssistantThreadMutation,
  parseAssistantSSE,
  sendAssistantMessage,
  type AssistantThread,
} from "./assistant"

async function withMockedFetch(
  mockedFetch: typeof fetch,
  run: () => Promise<void>
) {
  const originalFetch = globalThis.fetch
  globalThis.fetch = mockedFetch
  try {
    await run()
  } finally {
    globalThis.fetch = originalFetch
  }
}

test("parseAssistantSSE assembles chunked frames", async () => {
  const chunks = [
    'data: {"type":"tool_status","data":{"name":"query_transactions"}}\n',
    '\ndata: {"type":"tool_artifact","data":{"toolSummary":"Checked"}',
    '}\n\ndata: {"type":"token","data":{"delta":"Hello"}}\n\n',
  ]
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of chunks)
        controller.enqueue(new TextEncoder().encode(chunk))
      controller.close()
    },
  })
  const events: unknown[] = []
  await parseAssistantSSE(new Response(stream), (event) => events.push(event))
  assert.deepEqual(events, [
    { type: "tool_status", data: { name: "query_transactions" } },
    { type: "tool_artifact", data: { toolSummary: "Checked" } },
    { type: "token", data: { delta: "Hello" } },
  ])
})

test("parseAssistantSSE rejects non-success responses", async () => {
  await assert.rejects(
    parseAssistantSSE(new Response("no", { status: 500 }), () => {}),
    /failed/
  )
})

test("parseAssistantSSE stops reading after its signal is aborted", async () => {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(
        new TextEncoder().encode(
          'data: {"type":"token","data":{"delta":"first"}}\n\n' +
            'data: {"type":"token","data":{"delta":"second"}}\n\n'
        )
      )
    },
  })
  const abortController = new AbortController()
  const events: unknown[] = []

  await parseAssistantSSE(
    new Response(stream),
    (event) => {
      events.push(event)
      abortController.abort()
    },
    abortController.signal
  )

  assert.equal(events.length, 1)
})

test("sendAssistantMessage includes the saved user message ID for reruns", async () => {
  let requestUrl = ""
  let requestBody = ""
  await withMockedFetch(
    async (input, init) => {
      requestUrl = String(input)
      requestBody = String(init?.body)
      return new Response("event stream")
    },
    async () => {
      await sendAssistantMessage("thread/1", "Original prompt", "message/1")
    }
  )

  assert.equal(requestUrl, "/api/assistant/threads/thread%2F1/messages")
  assert.deepEqual(JSON.parse(requestBody), {
    prompt: "Original prompt",
    rerunMessageId: "message/1",
  })
})

test("assistant thread query factories fetch through TanStack Query", async () => {
  const thread: AssistantThread = {
    id: "thread/1",
    title: "Budget",
    createdAt: "2026-12-08T00:00:00Z",
    updatedAt: "2026-12-08T00:00:00Z",
    messages: [],
  }
  const queryClient = new QueryClient()
  const requestedUrls: string[] = []

  try {
    await withMockedFetch(
      async (input, init) => {
        requestedUrls.push(String(input))
        assert.ok(init?.signal)
        const body =
          String(input) === "/api/assistant/threads" ? [thread] : thread
        return new Response(JSON.stringify(body), {
          headers: { "Content-Type": "application/json" },
        })
      },
      async () => {
        const threads = await queryClient.fetchQuery(assistantThreadsQuery())
        const result = await queryClient.fetchQuery(
          assistantThreadQuery("thread/1")
        )
        assert.deepEqual(threads, [thread])
        assert.deepEqual(result, thread)
      }
    )

    assert.deepEqual(assistantThreadsQuery().queryKey, assistantThreadsQueryKey)
    assert.deepEqual(assistantThreadQueryKey("thread/1"), [
      "assistant",
      "thread",
      "thread/1",
    ])
    assert.deepEqual(requestedUrls, [
      "/api/assistant/threads",
      "/api/assistant/threads/thread%2F1",
    ])
  } finally {
    queryClient.clear()
  }
})

test("assistant thread mutations update and invalidate their query caches", async () => {
  const thread: AssistantThread = {
    id: "thread-1",
    title: "New chat",
    createdAt: "2026-12-08T00:00:00Z",
    updatedAt: "2026-12-08T00:00:00Z",
  }
  const queryClient = new QueryClient()
  queryClient.setQueryData(assistantThreadsQuery().queryKey, [thread])

  try {
    await withMockedFetch(
      async (input, init) => {
        if (init?.method === "POST") {
          return new Response(JSON.stringify(thread), {
            headers: { "Content-Type": "application/json" },
          })
        }
        assert.equal(String(input), "/api/assistant/threads/thread-1")
        return new Response(null, { status: 204 })
      },
      async () => {
        const createMutation = queryClient
          .getMutationCache()
          .build(queryClient, createAssistantThreadMutation(queryClient))
        await createMutation.execute(undefined)

        assert.deepEqual(
          queryClient.getQueryData(assistantThreadQueryKey(thread.id)),
          thread
        )
        assert.equal(
          queryClient.getQueryCache().find({
            queryKey: assistantThreadsQueryKey,
          })?.state.isInvalidated,
          true
        )

        const deleteMutation = queryClient
          .getMutationCache()
          .build(queryClient, deleteAssistantThreadMutation(queryClient))
        await deleteMutation.execute(thread.id)

        assert.equal(
          queryClient.getQueryData(assistantThreadQueryKey(thread.id)),
          undefined
        )
        assert.deepEqual(queryClient.getQueryData(assistantThreadsQueryKey), [])
      }
    )
  } finally {
    queryClient.clear()
  }
})
