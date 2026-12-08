import type { UIMessage } from "@tanstack/ai-react"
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

export function toTanStackUIMessages(
  messages: AssistantMessage[]
): UIMessage[] {
  return messages.map((message) => ({
    id: message.id,
    role: message.role,
    createdAt: message.createdAt ? new Date(message.createdAt) : undefined,
    parts: [{ type: "text", content: message.content }],
  }))
}

export function extractUIMessageText(message: UIMessage): string {
  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => ("content" in part ? part.content : ""))
    .join("")
}
