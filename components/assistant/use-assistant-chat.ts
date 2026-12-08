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
  const threadsQuery = useQuery(assistantThreadsQuery())
  const threads = threadsQuery.data ?? EMPTY_THREADS

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const activeId = selectedId ?? threads[0]?.id ?? null
  const activeIdRef = useRef<string | null>(activeId)

  useEffect(() => {
    activeIdRef.current = activeId
  }, [activeId])

  const activeThreadQuery = useQuery({
    ...assistantThreadQuery(activeId ?? ""),
    enabled: activeId !== null,
  })
  const persistedMessages = activeThreadQuery.data?.messages ?? EMPTY_MESSAGES

  const createMutation = useMutation(createAssistantThreadMutation(queryClient))
  const deleteMutation = useMutation(deleteAssistantThreadMutation(queryClient))

  const refreshActiveThread = useCallback(async () => {
    const id = activeIdRef.current
    if (!id) return
    await Promise.all([
      queryClient.fetchQuery({ ...assistantThreadQuery(id), staleTime: 0 }),
      queryClient.invalidateQueries({ queryKey: assistantThreadsQueryKey }),
    ])
  }, [queryClient])

  const createNewThread = useCallback(async () => {
    const created = await createMutation.mutateAsync()
    activeIdRef.current = created.id
    setSelectedId(created.id)
    return created.id
  }, [createMutation])

  const removeThread = useCallback(
    async (id: string) => {
      await deleteMutation.mutateAsync(id)
      if (activeId !== id) return
      const fallback = threads.find((t) => t.id !== id)?.id ?? null
      setSelectedId(fallback)
    },
    [activeId, deleteMutation, threads]
  )

  return {
    threads,
    activeId,
    activeIdRef,
    setSelectedId,
    persistedMessages,
    refreshActiveThread,
    createNewThread,
    removeThread,
  }
}

export function useAssistantChat() {
  const {
    threads,
    activeId,
    activeIdRef,
    setSelectedId,
    persistedMessages,
    refreshActiveThread,
    createNewThread,
    removeThread,
  } = useAssistantThreads()

  const connection = useMemo(
    () =>
      fetchServerSentEvents("/api/assistant/chat", {
        body: { threadId: activeId },
      }),
    [activeId]
  )

  const {
    messages: liveMessages,
    isLoading,
    error,
    sendMessage,
    stop,
    setMessages,
  } = useChat({
    threadId: activeId ?? "new",
    connection,
    onFinish: () => {
      void refreshActiveThread()
    },
  })

  useEffect(() => {
    if (isLoading) return
    setMessages(toTanStackUIMessages(persistedMessages))
  }, [activeId, persistedMessages, isLoading, setMessages])

  const displayMessages = useMemo(
    () => mergeDisplayMessages(liveMessages, persistedMessages, activeId ?? ""),
    [liveMessages, persistedMessages, activeId]
  )

  const sendPrompt = useCallback(
    async (rawPrompt: string) => {
      const trimmed = rawPrompt.trim()
      if (!trimmed || isLoading) return
      if (!activeIdRef.current) {
        await createNewThread()
      }
      await sendMessage(trimmed)
    },
    [activeIdRef, createNewThread, isLoading, sendMessage]
  )

  return {
    threads,
    activeId,
    setSelectedId,
    displayMessages,
    isLoading,
    error: error?.message ?? null,
    sendPrompt,
    stop,
    createNewThread,
    removeThread,
  }
}
