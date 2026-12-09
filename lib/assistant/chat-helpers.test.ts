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

  test("includes configured IANA timezone, resolved dates, and behavioral rules in system prompt", () => {
    // 2026-01-01T18:00:00Z is 2026-01-02 in Asia/Jakarta (+07:00), testing timezone + year rollover
    const prompt = buildAssistantSystemPrompt({
      timezone: "Asia/Jakarta",
      now: new Date("2026-01-01T18:00:00Z"),
      categories: ["Food", "Housing"],
      accounts: ["Checking", "Savings"],
    })
    assert.match(prompt, /Asia\/Jakarta/)
    assert.match(prompt, /read-only/)
    assert.match(prompt, /exclude transfers/)
    assert.match(prompt, /2026-01-02/)
    assert.match(prompt, /2026-01-01 to 2026-01-31/)
    assert.match(prompt, /2025-12-01 to 2025-12-31/)
    assert.match(prompt, /Categories: Food, Housing/)
    assert.match(prompt, /Accounts: Checking, Savings/)
    assert.match(prompt, /optional/i)
    assert.match(prompt, /internal tool names/i)
    assert.match(prompt, /spending_drivers/)
    assert.match(prompt, /formal financial advice/i)
  })

  test("omits empty category and account lists cleanly from system prompt", () => {
    const prompt = buildAssistantSystemPrompt({
      timezone: "UTC",
      now: new Date("2026-05-15T12:00:00Z"),
      categories: [],
      accounts: [],
    })
    assert.match(prompt, /2026-05-15/)
    assert.match(prompt, /2026-05-01 to 2026-05-31/)
    assert.match(prompt, /2026-04-01 to 2026-04-30/)
    assert.doesNotMatch(prompt, /Categories:/)
    assert.doesNotMatch(prompt, /Accounts:/)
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
