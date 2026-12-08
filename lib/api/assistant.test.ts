import assert from "node:assert/strict"
import { test } from "node:test"

import { parseAssistantSSE } from "./assistant"

test("parseAssistantSSE assembles chunked frames", async () => {
  const chunks = [
    'data: {"type":"tool_status","data":{"name":"query_transactions"}}\n',
    '\ndata: {"type":"tool_artifact","data":{"toolSummary":"Checked"}',
    '}\n\ndata: {"type":"token","data":{"delta":"Hello"}}\n\n',
  ]
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk))
      controller.close()
    },
  })
  const events: unknown[] = []
  await parseAssistantSSE(new Response(stream), (event) => events.push(event))
  assert.equal(events.length, 3)
})

test("parseAssistantSSE rejects non-success responses", async () => {
  await assert.rejects(
    parseAssistantSSE(new Response("no", { status: 500 }), () => {}),
    /failed/
  )
})
