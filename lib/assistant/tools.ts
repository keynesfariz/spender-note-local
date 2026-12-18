import { toolDefinition } from "@tanstack/ai"

import type { AssistantToolArtifact } from "@/lib/api/assistant"

type GoToolResponse = {
  data: Record<string, unknown>
  artifact?: AssistantToolArtifact
  error?: string
}

function recordToolArtifact(
  artifact: AssistantToolArtifact | undefined,
  collectedArtifacts: AssistantToolArtifact[]
) {
  if (artifact?.toolSummary) {
    collectedArtifacts.push(artifact)
  }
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
  recordToolArtifact(payload.artifact, collectedArtifacts)
  return payload.data
}

const PERIOD_PRESETS = [
  "current_cycle",
  "last_cycle",
  "this_month",
  "last_month",
] as const

const OPTIONAL_PERIOD_PROPERTIES = {
  period: {
    type: "string",
    enum: [...PERIOD_PRESETS],
    description:
      "Optional named period preset. Omit unless the user asks for a specific period.",
  },
  from: {
    type: "string",
    format: "date",
    description:
      "Optional inclusive start date (YYYY-MM-DD). Omit unless a custom range is requested.",
  },
  to: {
    type: "string",
    format: "date",
    description:
      "Optional inclusive end date (YYYY-MM-DD). Omit unless a custom range is requested.",
  },
}

const ASSISTANT_TOOL_DEFS = [
  toolDefinition({
    name: "query_transactions",
    description:
      "Filter transactions and return exact count, formatted per-currency expense/income/net-spending totals, top rows, and a verified transaction link. Every filter is optional; omit any filter the user did not ask for.",
    inputSchema: {
      type: "object",
      required: [],
      properties: {
        ...OPTIONAL_PERIOD_PROPERTIES,
        category: {
          type: "string",
          description:
            "Optional category name (case-insensitive). Omit unless requested.",
        },
        tag: {
          type: "string",
          description:
            "Optional tag name (case-insensitive). Omit unless requested.",
        },
        account: {
          type: "string",
          description:
            "Optional human-readable account name (case-insensitive). Omit unless requested.",
        },
        search: {
          type: "string",
          description:
            "Optional keyword to match description or note. Omit unless requested.",
        },
        untagged: {
          type: "boolean",
          description:
            "Optional. Set true only when asked for untagged transactions.",
        },
        uncategorized: {
          type: "boolean",
          description:
            "Optional. Set true only when asked for uncategorized transactions.",
        },
        unreviewed: {
          type: "boolean",
          description:
            "Optional. Set true only when asked for unreviewed transactions.",
        },
        type: {
          type: "string",
          enum: ["expense", "income", "transfer"],
          description:
            "Optional transaction type. Omit unless the user asks for expenses, income, or transfers.",
        },
        minAmount: {
          type: "integer",
          description:
            "Optional minimum amount in minor units. Omit unless requested.",
        },
        maxAmount: {
          type: "integer",
          description:
            "Optional maximum amount in minor units. Omit unless requested.",
        },
      },
    },
  }),
  toolDefinition({
    name: "compare_periods",
    description:
      "Compare expense, income, net spending, daily averages, and per-category expense deltas between two periods. Pass either periodA and periodB presets, or fromA/toA and fromB/toB dates.",
    inputSchema: {
      type: "object",
      required: [],
      properties: {
        periodA: {
          type: "string",
          enum: [...PERIOD_PRESETS],
          description:
            "Optional preset for period A (alternative to fromA/toA).",
        },
        periodB: {
          type: "string",
          enum: [...PERIOD_PRESETS],
          description:
            "Optional preset for period B (alternative to fromB/toB).",
        },
        fromA: {
          type: "string",
          format: "date",
          description:
            "Optional inclusive start date for period A (YYYY-MM-DD).",
        },
        toA: {
          type: "string",
          format: "date",
          description: "Optional inclusive end date for period A (YYYY-MM-DD).",
        },
        fromB: {
          type: "string",
          format: "date",
          description:
            "Optional inclusive start date for period B (YYYY-MM-DD).",
        },
        toB: {
          type: "string",
          format: "date",
          description: "Optional inclusive end date for period B (YYYY-MM-DD).",
        },
      },
    },
  }),
  toolDefinition({
    name: "category_and_tag_usage",
    description:
      "Rank categories and tags by transaction count and formatted expense totals by currency, with untagged and uncategorized counts. Optionally scope with period or from/to; omit for all-time.",
    inputSchema: {
      type: "object",
      required: [],
      properties: {
        ...OPTIONAL_PERIOD_PROPERTIES,
      },
    },
  }),
  toolDefinition({
    name: "spending_drivers",
    description:
      "Summarize top expense descriptions, repeated-description charge patterns, category concentration, and per-account cashflow by currency. Optionally scope with period or from/to; omit for all-time.",
    inputSchema: {
      type: "object",
      required: [],
      properties: {
        ...OPTIONAL_PERIOD_PROPERTIES,
      },
    },
  }),
] as const

export function createAssistantTools(
  origin: string,
  collectedArtifacts: AssistantToolArtifact[]
) {
  return ASSISTANT_TOOL_DEFS.map((def) =>
    def.server((args) =>
      callGoAssistantTool(
        origin,
        def.name,
        (args ?? {}) as Record<string, unknown>,
        collectedArtifacts
      )
    )
  )
}
