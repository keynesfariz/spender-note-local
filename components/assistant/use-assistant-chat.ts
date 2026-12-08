"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  fetchServerSentEvents,
  useChat,
  type UIMessage,
} from "@tanstack/ai-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
  assistantThreadQuery,
  assistantThreadsQuery,
  assistantThreadsQueryKey,
  createAssistantThreadMutation,
  deleteAssistantThreadMutation,
  extractUIMessageText,
  toTanStackUIMessages,
  type AssistantMessage,
  type AssistantThread,
} from "@/lib/api/assistant"

const EMPTY_THREADS: AssistantThread[] = []
const EMPTY_MESSAGES: AssistantMessage[] = []

let currentThreadId: string | null = null

const assistantChatConnection = fetchServerSentEvents(
  "/api/assistant/chat",
  () => ({
    body: { threadId: currentThreadId },
  })
)

function toDisplayMessage(
  live: UIMessage,
  saved: AssistantMessage | undefined,
  threadId: string
): AssistantMessage {
  return {
    id: live.id,
    threadId,
    role: live.role as "user" | "assistant",
    content: extractUIMessageText(live),
    artifacts: saved?.artifacts ?? [],
    createdAt: saved?.createdAt ?? live.createdAt?.toISOString() ?? "",
  }
}

function mergeDisplayMessages(
  liveMessages: readonly UIMessage[],
  persistedMessages: AssistantMessage[],
  threadId: string
): AssistantMessage[] {
  const persistedById = new Map(persistedMessages.map((m) => [m.id, m]))
  return liveMessages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => toDisplayMessage(m, persistedById.get(m.id), threadId))
}

function useAssistantThreads() {
  const queryClient = useQueryClient()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const threadsQuery = useQuery(assistantThreadsQuery())
  const threads = threadsQuery.data ?? EMPTY_THREADS
  const activeId = selectedId ?? threads[0]?.id ?? null

  const activeThreadQuery = useQuery({
    ...assistantThreadQuery(activeId ?? ""),
    enabled: activeId !== null,
  })
  const persistedMessages = activeThreadQuery.data?.messages ?? EMPTY_MESSAGES

  const createMutation = useMutation(createAssistantThreadMutation(queryClient))
  const deleteMutation = useMutation(deleteAssistantThreadMutation(queryClient))

  useEffect(() => {
    currentThreadId = activeId
  }, [activeId])

  const refreshActiveThread = useCallback(async () => {
    const id = currentThreadId
    if (!id) return
    await Promise.all([
      queryClient.fetchQuery({ ...assistantThreadQuery(id), staleTime: 0 }),
      queryClient.invalidateQueries({ queryKey: assistantThreadsQueryKey }),
    ])
  }, [queryClient])

  const createNewThread = useCallback(async () => {
    const created = await createMutation.mutateAsync()
    currentThreadId = created.id
    setSelectedId(created.id)
    return created.id
  }, [createMutation])

  const removeThread = useCallback(
    async (id: string) => {
      await deleteMutation.mutateAsync(id)
      if (activeId !== id) return
      const fallback = threads.find((t) => t.id !== id)?.id ?? null
      currentThreadId = fallback
      setSelectedId(fallback)
    },
    [activeId, deleteMutation, threads]
  )

  return {
    threads,
    activeId,
    setSelectedId,
    persistedMessages,
    refreshActiveThread,
    createNewThread,
    removeThread,
  }
}

export function useAssistantChat() {
  const threadState = useAssistantThreads()
  const { activeId, persistedMessages, refreshActiveThread, createNewThread } =
    threadState

  const {
    messages: liveMessages,
    isLoading,
    error,
    sendMessage,
    stop,
    setMessages,
  } = useChat({
    threadId: activeId ?? "new",
    connection: assistantChatConnection,
    onFinish: () => {
      void refreshActiveThread()
    },
  })

  const lastHydratedKeyRef = useRef<string>("")
  const persistedKey = `${activeId ?? ""}:${persistedMessages.length}:${persistedMessages.at(-1)?.id ?? ""}`

  useEffect(() => {
    if (isLoading || lastHydratedKeyRef.current === persistedKey) return
    lastHydratedKeyRef.current = persistedKey
    setMessages(toTanStackUIMessages(persistedMessages))
  }, [persistedKey, persistedMessages, isLoading, setMessages])

  const displayMessages = useMemo(
    () => mergeDisplayMessages(liveMessages, persistedMessages, activeId ?? ""),
    [liveMessages, persistedMessages, activeId]
  )

  const sendPrompt = useCallback(
    async (rawPrompt: string) => {
      const trimmed = rawPrompt.trim()
      if (!trimmed || isLoading) return
      if (!currentThreadId) {
        await createNewThread()
      }
      await sendMessage(trimmed)
    },
    [createNewThread, isLoading, sendMessage]
  )

  return {
    ...threadState,
    displayMessages,
    isLoading,
    error: error?.message ?? null,
    sendPrompt,
    stop,
  }
}
