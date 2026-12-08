import { toolDefinition } from "@tanstack/ai"

import type { AssistantToolArtifact } from "@/lib/api/assistant"

type GoToolResponse = {
  data: Record<string, unknown>
  artifact?: AssistantToolArtifact
  error?: string
}

async function callGoAssistantTool(
  origin: string,
  name: string,
  args: Record<string, unknown>,
  collectedArtifacts: AssistantToolArtifact[]
) {
  const response = await fetch(`${origin}/api/assistant/tools`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, args }),
  })
  const payload = (await response.json().catch(() => ({}))) as GoToolResponse
  if (!response.ok) {
    throw new Error(payload.error || `Tool ${name} failed (${response.status})`)
  }
  if (payload.artifact?.toolSummary) {
    collectedArtifacts.push(payload.artifact)
  }
  return payload.data
}

const queryTransactionsDef = toolDefinition({
  name: "query_transactions",
  description:
    "Filter transactions and return exact count, per-currency expense/income/net-spending totals, top rows, and a verified transaction link.",
  inputSchema: {
    type: "object",
    properties: {
      category: { type: "string" },
      tag: { type: "string" },
      accountId: { type: "string" },
      search: { type: "string" },
      untagged: { type: "boolean" },
      uncategorized: { type: "boolean" },
      unreviewed: { type: "boolean" },
      type: { type: "string", enum: ["expense", "income", "transfer"] },
      from: { type: "string", format: "date" },
      to: { type: "string", format: "date" },
      minAmount: { type: "integer" },
      maxAmount: { type: "integer" },
    },
  },
})

const comparePeriodsDef = toolDefinition({
  name: "compare_periods",
  description:
    "Compare expense, income, net spending, and per-category expense deltas between two inclusive date ranges.",
  inputSchema: {
    type: "object",
    required: ["fromA", "toA", "fromB", "toB"],
    properties: {
      fromA: { type: "string", format: "date" },
      toA: { type: "string", format: "date" },
      fromB: { type: "string", format: "date" },
      toB: { type: "string", format: "date" },
    },
  },
})

const categoryAndTagUsageDef = toolDefinition({
  name: "category_and_tag_usage",
  description:
    "Rank categories and tags by transaction count and expense totals by currency; include untagged and uncategorized counts with verified links.",
  inputSchema: {
    type: "object",
    properties: {},
  },
})

const spendingDriversDef = toolDefinition({
  name: "spending_drivers",
  description:
    "Summarize all-time top expense descriptions, repeated-description charge patterns, category concentration, and per-account cashflow by currency.",
  inputSchema: {
    type: "object",
    properties: {},
  },
})

export function createAssistantTools(
  origin: string,
  collectedArtifacts: AssistantToolArtifact[]
) {
  return [
    queryTransactionsDef.server((args) =>
      callGoAssistantTool(
        origin,
        "query_transactions",
        (args ?? {}) as Record<string, unknown>,
        collectedArtifacts
      )
    ),
    comparePeriodsDef.server((args) =>
      callGoAssistantTool(
        origin,
        "compare_periods",
        (args ?? {}) as Record<string, unknown>,
        collectedArtifacts
      )
    ),
    categoryAndTagUsageDef.server((args) =>
      callGoAssistantTool(
        origin,
        "category_and_tag_usage",
        (args ?? {}) as Record<string, unknown>,
        collectedArtifacts
      )
    ),
    spendingDriversDef.server((args) =>
      callGoAssistantTool(
        origin,
        "spending_drivers",
        (args ?? {}) as Record<string, unknown>,
        collectedArtifacts
      )
    ),
  ]
}
