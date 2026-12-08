import assert from "node:assert/strict"
import { describe, test } from "node:test"

import {
  buildAssistantSystemPrompt,
  extractLatestUserPrompt,
  formatAssistantError,
  normalizeLocalOpenAIBaseUrl,
} from "./chat-helpers"

describe("assistant chat helpers", () => {
  test("normalizes local OpenAI-compatible base URLs with /v1", () => {
    assert.equal(
      normalizeLocalOpenAIBaseUrl("http://127.0.0.1:1234/"),
      "http://127.0.0.1:1234/v1"
    )
    assert.equal(
      normalizeLocalOpenAIBaseUrl("http://127.0.0.1:1234/v1/"),
      "http://127.0.0.1:1234/v1"
    )
    assert.equal(normalizeLocalOpenAIBaseUrl(""), "")
  })

  test("includes configured IANA timezone and read-only rules in system prompt", () => {
    const prompt = buildAssistantSystemPrompt("Asia/Jakarta")
    assert.match(prompt, /Asia\/Jakarta/)
    assert.match(prompt, /read-only/)
    assert.match(prompt, /exclude transfers/)
  })

  test("maps unsupported tool errors to actionable Settings guidance", () => {
    const message = formatAssistantError(
      new Error("400 Bad Request: model does not support tools")
    )
    assert.match(message, /Settings -> Local LLM/)
    assert.match(message, /Assistant model/)
  })

  test("extracts the latest user prompt from content or parts", () => {
    assert.equal(
      extractLatestUserPrompt([
        { role: "user", content: "First question" },
        { role: "assistant", content: "Answer" },
        {
          role: "user",
          parts: [{ type: "text", content: "Show untagged transactions" }],
        },
      ]),
      "Show untagged transactions"
    )
  })
})
