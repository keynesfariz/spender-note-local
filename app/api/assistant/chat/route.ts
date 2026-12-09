import {
  chat,
  maxIterations,
  toServerSentEventsResponse,
  type StreamChunk,
} from "@tanstack/ai"
import { openaiCompatible } from "@tanstack/ai-openai/compatible"

import type { AssistantToolArtifact } from "@/lib/api/assistant"
import type { SavedSettingsView } from "@/lib/api/types.generated"
import {
  buildAssistantSystemPrompt,
  extractLatestUserPrompt,
  formatAssistantError,
  normalizeLocalOpenAIBaseUrl,
} from "@/lib/assistant/chat-helpers"
import { createAssistantTools } from "@/lib/assistant/tools"

type IncomingChatMessage = {
  role: "user" | "assistant" | "system"
  content?: string
  parts?: Array<{ type: string; content?: string; text?: string }>
}

type ChatBody = {
  threadId?: string
  data?: { threadId?: string }
  messages?: IncomingChatMessage[]
}

function readThreadId(body: ChatBody): string {
  const raw = body.threadId ?? body.data?.threadId ?? ""
  return raw.trim()
}

async function parseChatRequest(request: Request) {
  const body = (await request.json()) as ChatBody
  const threadId = readThreadId(body)
  if (!threadId) {
    return { error: "Assistant threadId is required." as const }
  }
  const messages = body.messages ?? []
  const latestPrompt = extractLatestUserPrompt(messages)
  if (!latestPrompt) {
    return { error: "A user prompt is required." as const }
  }
  return { threadId, messages, latestPrompt }
}

function pickPreferredModel(settings: SavedSettingsView): string {
  const raw = settings.llm_assistant_model || settings.llm_model || ""
  return raw.trim()
}

function resolveRuntimeConfig(settings: SavedSettingsView) {
  const baseURL = normalizeLocalOpenAIBaseUrl(settings.llm_base_url ?? "")
  const model = pickPreferredModel(settings)
  const missing = [baseURL, model].some((v) => !v)
  if (missing) {
    throw new Error(
      "Configure a Local LLM server URL and model in Settings -> Local LLM first."
    )
  }
  return { baseURL, model, timezone: settings.timezone ?? "UTC" }
}

async function loadNamedList(url: string): Promise<string[]> {
  try {
    const response = await fetch(url, { cache: "no-store" })
    if (!response.ok) return []
    const items = (await response.json()) as Array<{ name?: string }>
    if (!Array.isArray(items)) return []
    return items
      .map((item) => (typeof item.name === "string" ? item.name.trim() : ""))
      .filter(Boolean)
  } catch {
    return []
  }
}

async function loadAssistantRuntime(origin: string) {
  const [settingsResponse, categories, accounts] = await Promise.all([
    fetch(`${origin}/api/settings?view=saved`, { cache: "no-store" }),
    loadNamedList(`${origin}/api/categories`),
    loadNamedList(`${origin}/api/accounts?view=options`),
  ])
  if (!settingsResponse.ok) {
    throw new Error("Failed to load Local LLM settings.")
  }
  const settings = (await settingsResponse.json()) as SavedSettingsView
  return {
    ...resolveRuntimeConfig(settings),
    categories,
    accounts,
  }
}

async function persistThreadMessage(
  origin: string,
  threadId: string,
  role: "user" | "assistant",
  content: string,
  artifacts: AssistantToolArtifact[] = []
) {
  const response = await fetch(
    `${origin}/api/assistant/threads/${encodeURIComponent(threadId)}/messages`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role, content, artifacts }),
    }
  )
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      error?: string
    }
    throw new Error(body.error || `Failed to save ${role} message.`)
  }
}

function readChunkDelta(chunk: StreamChunk): string {
  if (chunk.type === "TEXT_MESSAGE_CONTENT" && "delta" in chunk) {
    return chunk.delta
  }
  return ""
}

function normalizeStreamChunk(chunk: StreamChunk): StreamChunk {
  if (chunk.type === "RUN_ERROR" && "error" in chunk && chunk.error) {
    return {
      ...chunk,
      error: {
        ...chunk.error,
        message: formatAssistantError(chunk.error.message),
      },
    }
  }
  return chunk
}

async function* trackAndPersistStream(
  source: AsyncIterable<StreamChunk>,
  origin: string,
  threadId: string,
  collectedArtifacts: AssistantToolArtifact[]
): AsyncIterable<StreamChunk> {
  let assistantText = ""
  for await (const chunk of source) {
    assistantText += readChunkDelta(chunk)
    yield normalizeStreamChunk(chunk)
  }
  const finalContent = assistantText.trim()
  if (finalContent) {
    await persistThreadMessage(
      origin,
      threadId,
      "assistant",
      finalContent,
      collectedArtifacts
    )
  }
}

export async function POST(request: Request) {
  const origin = new URL(request.url).origin
  try {
    const parsed = await parseChatRequest(request)
    if ("error" in parsed) {
      return Response.json({ error: parsed.error }, { status: 400 })
    }

    const runtime = await loadAssistantRuntime(origin)
    await persistThreadMessage(
      origin,
      parsed.threadId,
      "user",
      parsed.latestPrompt
    )

    const collectedArtifacts: AssistantToolArtifact[] = []
    const provider = openaiCompatible({
      name: "local-llm",
      baseURL: runtime.baseURL,
      apiKey: "local",
      api: "chat-completions",
      models: [runtime.model] as const,
    })

    const stream = chat({
      adapter: provider(runtime.model),
      threadId: parsed.threadId,
      messages: parsed.messages as never,
      systemPrompts: [
        buildAssistantSystemPrompt({
          timezone: runtime.timezone,
          categories: runtime.categories,
          accounts: runtime.accounts,
        }),
      ],
      tools: createAssistantTools(origin, collectedArtifacts),
      agentLoopStrategy: maxIterations(5),
    })

    return toServerSentEventsResponse(
      trackAndPersistStream(stream, origin, parsed.threadId, collectedArtifacts)
    )
  } catch (error) {
    return Response.json(
      { error: formatAssistantError(error) },
      { status: 500 }
    )
  }
}
