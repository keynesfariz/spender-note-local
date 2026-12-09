import {
  shiftYearMonth,
  utcToDateInputValue,
  yearMonthToDateRange,
} from "@/lib/format"

export function normalizeLocalOpenAIBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "")
  if (!trimmed) return ""
  return trimmed.endsWith("/v1") ? trimmed : `${trimmed}/v1`
}

type AssistantPromptContext = {
  timezone: string
  now?: Date
  categories?: string[]
  accounts?: string[]
}

function formatYearMonthRange(yearMonth: string): string {
  const range = yearMonthToDateRange(yearMonth)
  return range ? `${range.from} to ${range.to}` : yearMonth
}

export function buildAssistantSystemPrompt(
  context: AssistantPromptContext
): string {
  const tz = context.timezone.trim() || "UTC"
  const now = context.now ?? new Date()
  const today = utcToDateInputValue(now.toISOString(), tz)
  const currentMonth = today.slice(0, 7)
  const currentRange = formatYearMonthRange(currentMonth)
  const lastRange = formatYearMonthRange(shiftYearMonth(currentMonth, -1))

  const lines = [
    "You are a strictly read-only personal finance assistant for Spender Note.",
    `Today is ${today} in the user's configured IANA timezone (${tz}).`,
    `Resolved spending periods: current_cycle / this_month = ${currentRange}; last_cycle / last_month = ${lastRange}.`,
    "Use the curated read-only tools for every financial number, total, category ranking, or transaction lookup.",
    "All tool filters are optional: omit any filter the user did not ask for, and never ask the user for extra filters, exact dates, or internal account IDs.",
    "Respect Net spending rules: exclude transfers and ignored items from spending totals.",
    "Never mention internal tool names or raw schema/minor-unit field names in your reply; present clean human-readable currency amounts.",
    "On open-ended spending-reduction questions, proactively call spending_drivers for current_cycle first and present concrete data-backed observations with a brief one-line note that this is a data summary rather than formal financial advice.",
    "Never fabricate numbers or URLs. If a question cannot be answered with the curated tools, say so clearly and point the user to the closest filtered /transactions view.",
    "Keep answers concise, grounded in tool results, and easy to scan.",
  ]

  const categories = (context.categories ?? [])
    .map((name) => name.trim())
    .filter(Boolean)
  if (categories.length > 0) {
    lines.push(`Categories: ${categories.join(", ")}.`)
  }

  const accounts = (context.accounts ?? [])
    .map((name) => name.trim())
    .filter(Boolean)
  if (accounts.length > 0) {
    lines.push(`Accounts: ${accounts.join(", ")}.`)
  }

  return lines.join(" ")
}

export function formatAssistantError(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "Assistant request failed."
  const lower = raw.toLowerCase()
  if (
    lower.includes("tool") ||
    lower.includes("function calling") ||
    lower.includes("400")
  ) {
    return "The selected local LLM does not appear to support OpenAI tool calling. Choose a tool-capable model in Settings -> Local LLM (Assistant model override)."
  }
  if (
    lower.includes("econnrefused") ||
    lower.includes("fetch failed") ||
    lower.includes("network")
  ) {
    return "Could not reach the local LLM server. Check that your server is running and verify the URL in Settings -> Local LLM."
  }
  return raw
}

type IncomingMessageLike = {
  role?: string
  content?: unknown
  parts?: Array<{ type?: string; content?: string; text?: string }>
}

function readMessageText(message: IncomingMessageLike): string {
  if (typeof message.content === "string" && message.content.trim()) {
    return message.content.trim()
  }
  if (!Array.isArray(message.parts)) return ""
  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.content ?? part.text ?? "")
    .join("")
    .trim()
}

export function extractLatestUserPrompt(
  messages: IncomingMessageLike[]
): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i]?.role === "user") {
      const text = readMessageText(messages[i])
      if (text) return text
    }
  }
  return ""
}
