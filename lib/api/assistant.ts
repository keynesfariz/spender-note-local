import {
  mutationOptions,
  queryOptions,
  type QueryClient,
} from "@tanstack/react-query"

type AssistantPreviewRow = {
  id: string
  remark: string
  amountMinor: number
  currency: string
  occurredAtUtc: string
  category: string
}

export type AssistantToolArtifact = {
  toolSummary: string
  deepLink?: string
  previewRows?: AssistantPreviewRow[]
  totalCount?: number
}

export type AssistantMessage = {
  id: string
  threadId: string
  role: "user" | "assistant"
  content: string
  artifacts: AssistantToolArtifact[]
  createdAt: string
}

export type AssistantThread = {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  messages?: AssistantMessage[]
}

type AssistantSSEEvent =
  | { type: "tool_status"; data: { name?: string } }
  | { type: "tool_artifact"; data: AssistantToolArtifact }
  | { type: "token"; data: { delta?: string } }
  | { type: "error"; data: { message?: string } }
  | { type: "done"; data: { messageId: string; createdAt: string } }

async function assistantFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error || `Request failed (${response.status})`)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export const assistantThreadsQueryKey = ["assistant", "threads"] as const

export const assistantThreadQueryKey = (id: string) =>
  ["assistant", "thread", id] as const

export const assistantThreadsQuery = () =>
  queryOptions({
    queryKey: assistantThreadsQueryKey,
    queryFn: ({ signal }) =>
      assistantFetch<AssistantThread[]>("/api/assistant/threads", { signal }),
  })

export const assistantThreadQuery = (id: string) =>
  queryOptions({
    queryKey: assistantThreadQueryKey(id),
    queryFn: ({ signal }) =>
      assistantFetch<AssistantThread>(
        `/api/assistant/threads/${encodeURIComponent(id)}`,
        { signal }
      ),
  })

const createAssistantThread = (title = "New chat") =>
  assistantFetch<AssistantThread>("/api/assistant/threads", {
    method: "POST",
    body: JSON.stringify({ title }),
  })

const deleteAssistantThread = (id: string) =>
  assistantFetch<void>(`/api/assistant/threads/${encodeURIComponent(id)}`, {
    method: "DELETE",
  })

export const createAssistantThreadMutation = (
  queryClient: Pick<QueryClient, "setQueryData" | "invalidateQueries">
) =>
  mutationOptions({
    mutationFn: () => createAssistantThread(),
    onSuccess: (thread) => {
      queryClient.setQueryData(assistantThreadQueryKey(thread.id), thread)
      void queryClient.invalidateQueries({ queryKey: assistantThreadsQueryKey })
    },
  })

export const deleteAssistantThreadMutation = (
  queryClient: Pick<
    QueryClient,
    "removeQueries" | "setQueryData" | "invalidateQueries"
  >
) =>
  mutationOptions({
    mutationFn: deleteAssistantThread,
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: assistantThreadQueryKey(id) })
      queryClient.setQueryData<AssistantThread[]>(
        assistantThreadsQueryKey,
        (threads) => threads?.filter((thread) => thread.id !== id)
      )
      void queryClient.invalidateQueries({ queryKey: assistantThreadsQueryKey })
    },
  })

// fallow-ignore-next-line complexity
export async function parseAssistantSSE(
  response: Response,
  onEvent: (event: AssistantSSEEvent) => void,
  signal?: AbortSignal
) {
  if (!response.ok) {
    throw new Error(`Assistant request failed (${response.status})`)
  }
  if (!response.body) throw new Error("Assistant response has no stream")
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel()
        return
      }
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let boundary = buffer.indexOf("\n\n")
      while (boundary >= 0) {
        if (signal?.aborted) {
          await reader.cancel()
          return
        }
        const frame = buffer.slice(0, boundary)
        buffer = buffer.slice(boundary + 2)
        for (const line of frame.split("\n")) {
          if (!line.startsWith("data: ")) continue
          const event = JSON.parse(line.slice(6)) as AssistantSSEEvent
          onEvent(event)
        }
        boundary = buffer.indexOf("\n\n")
      }
    }
  } finally {
    reader.releaseLock()
  }
}

export function sendAssistantMessage(
  threadId: string,
  prompt: string,
  rerunMessageId?: string,
  signal?: AbortSignal
) {
  return fetch(
    `/api/assistant/threads/${encodeURIComponent(threadId)}/messages`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, rerunMessageId }),
      signal,
    }
  )
}
