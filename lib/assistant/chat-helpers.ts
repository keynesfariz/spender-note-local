export function normalizeLocalOpenAIBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "")
  if (!trimmed) return ""
  return trimmed.endsWith("/v1") ? trimmed : `${trimmed}/v1`
}

export function buildAssistantSystemPrompt(timezone: string): string {
  const tz = timezone.trim() || "UTC"
  return [
    "You are a strictly read-only personal finance assistant for Spender Note.",
    `Always interpret dates and spending periods using the user's configured IANA timezone: ${tz}.`,
    "Use the curated read-only tools for every financial number, total, category ranking, or transaction lookup.",
    "Respect Net spending rules: exclude transfers and ignored items from spending totals.",
    "Never fabricate numbers or URLs. If a question cannot be answered with the curated tools, say so clearly and point the user to the closest filtered /transactions view.",
    "Keep answers concise, grounded in tool results, and easy to scan.",
  ].join(" ")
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
