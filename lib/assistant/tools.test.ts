import assert from "node:assert/strict"
import { describe, test } from "node:test"

import { createAssistantTools } from "./tools"

type JsonSchema = {
  type?: string
  required?: string[]
  properties?: Record<
    string,
    {
      type?: string
      enum?: readonly string[]
      description?: string
      format?: string
    }
  >
}

const EXPECTED_PRESETS = [
  "current_cycle",
  "last_cycle",
  "this_month",
  "last_month",
]

function getToolByName(name: string) {
  const tools = createAssistantTools("http://localhost:3000", [])
  const found = tools.find((tool) => tool.name === name)
  assert.ok(found, `Expected tool ${name} to be registered`)
  return found
}

describe("assistant tool schemas", () => {
  test("query_transactions declares required: [], period presets, and account name without accountId", () => {
    const tool = getToolByName("query_transactions")
    const schema = tool.inputSchema as JsonSchema

    assert.deepEqual(schema.required, [])
    assert.ok(
      schema.properties?.account,
      "Expected human-readable account filter"
    )
    assert.equal(
      schema.properties?.accountId,
      undefined,
      "Internal accountId must not be exposed to the LLM"
    )
    assert.deepEqual(schema.properties?.period?.enum, EXPECTED_PRESETS)

    for (const [key, prop] of Object.entries(schema.properties ?? {})) {
      assert.ok(
        prop.description && prop.description.toLowerCase().includes("optional"),
        `Property ${key} should state it is optional`
      )
    }
  })

  test("spending_drivers and category_and_tag_usage accept optional period, from, and to", () => {
    for (const toolName of ["spending_drivers", "category_and_tag_usage"]) {
      const tool = getToolByName(toolName)
      const schema = tool.inputSchema as JsonSchema

      assert.deepEqual(
        schema.required,
        [],
        `${toolName} should declare required: []`
      )
      assert.deepEqual(schema.properties?.period?.enum, EXPECTED_PRESETS)
      assert.equal(schema.properties?.from?.type, "string")
      assert.equal(schema.properties?.to?.type, "string")
    }
  })

  test("compare_periods accepts periodA/periodB presets alongside fromA/toA/fromB/toB and mentions daily averages", () => {
    const tool = getToolByName("compare_periods")
    const schema = tool.inputSchema as JsonSchema

    assert.deepEqual(schema.required, [])
    assert.deepEqual(schema.properties?.periodA?.enum, EXPECTED_PRESETS)
    assert.deepEqual(schema.properties?.periodB?.enum, EXPECTED_PRESETS)
    assert.equal(schema.properties?.fromA?.type, "string")
    assert.equal(schema.properties?.toA?.type, "string")
    assert.equal(schema.properties?.fromB?.type, "string")
    assert.equal(schema.properties?.toB?.type, "string")
    assert.match(tool.description.toLowerCase(), /daily average/)
  })
})
