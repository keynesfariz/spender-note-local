"use client"

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react"
import {
  fetchServerSentEvents,
  useChat,
  type UIMessage,
} from "@tanstack/ai-react"
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"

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

function resolveTimestamp(
  saved: AssistantMessage | undefined,
  live: UIMessage
): string {
  if (saved?.createdAt) return saved.createdAt
  return live.createdAt?.toISOString() ?? ""
}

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
    createdAt: resolveTimestamp(saved, live),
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

function buildPersistedKey(
  activeId: string | null,
  messages: AssistantMessage[]
): string {
  const lastId = messages.at(-1)?.id ?? ""
  return `${activeId ?? ""}:${messages.length}:${lastId}`
}

function useThreadMutations(
  queryClient: QueryClient,
  activeId: string | null,
  threads: AssistantThread[],
  setSelectedId: Dispatch<SetStateAction<string | null>>
) {
  const createMutation = useMutation(createAssistantThreadMutation(queryClient))
  const deleteMutation = useMutation(deleteAssistantThreadMutation(queryClient))

  const createNewThread = useCallback(async () => {
    const created = await createMutation.mutateAsync()
    currentThreadId = created.id
    setSelectedId(created.id)
    return created.id
  }, [createMutation, setSelectedId])

  const removeThread = useCallback(
    async (id: string) => {
      await deleteMutation.mutateAsync(id)
      if (activeId !== id) return
      const fallback = threads.find((t) => t.id !== id)?.id ?? null
      currentThreadId = fallback
      setSelectedId(fallback)
    },
    [activeId, deleteMutation, setSelectedId, threads]
  )

  return { createNewThread, removeThread }
}

function resolveActiveThreadId(
  selectedId: string | null,
  threads: AssistantThread[]
): string | null {
  if (selectedId) return selectedId
  return threads[0]?.id ?? null
}

function useActiveThreadMessages(activeId: string | null): AssistantMessage[] {
  const query = useQuery({
    ...assistantThreadQuery(activeId ?? ""),
    enabled: activeId !== null,
  })
  return query.data?.messages ?? EMPTY_MESSAGES
}

function useAssistantThreads() {
  const queryClient = useQueryClient()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const threadsQuery = useQuery(assistantThreadsQuery())
  const threads = threadsQuery.data ?? EMPTY_THREADS
  const activeId = resolveActiveThreadId(selectedId, threads)
  const persistedMessages = useActiveThreadMessages(activeId)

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

  const mutations = useThreadMutations(
    queryClient,
    activeId,
    threads,
    setSelectedId
  )

  return {
    threads,
    activeId,
    setSelectedId,
    persistedMessages,
    refreshActiveThread,
    ...mutations,
  }
}

export function useAssistantChat() {
  const threadState = useAssistantThreads()
  const { activeId, persistedMessages, refreshActiveThread, createNewThread } =
    threadState

  const chat = useChat({
    threadId: activeId ?? "new",
    connection: assistantChatConnection,
    onFinish: () => {
      void refreshActiveThread()
    },
  })
  const { isLoading, setMessages, sendMessage } = chat

  const lastHydratedKeyRef = useRef<string>("")
  const persistedKey = buildPersistedKey(activeId, persistedMessages)

  useEffect(() => {
    if (isLoading || lastHydratedKeyRef.current === persistedKey) return
    lastHydratedKeyRef.current = persistedKey
    setMessages(toTanStackUIMessages(persistedMessages))
  }, [persistedKey, persistedMessages, isLoading, setMessages])

  const displayMessages = useMemo(
    () =>
      mergeDisplayMessages(chat.messages, persistedMessages, activeId ?? ""),
    [chat.messages, persistedMessages, activeId]
  )

  const sendPrompt = useCallback(
    async (rawPrompt: string) => {
      const trimmed = rawPrompt.trim()
      if (!trimmed || isLoading) return
      if (!currentThreadId) await createNewThread()
      await sendMessage(trimmed)
    },
    [createNewThread, isLoading, sendMessage]
  )

  return {
    ...threadState,
    displayMessages,
    isLoading,
    error: chat.error?.message ?? null,
    sendPrompt,
    stop: chat.stop,
  }
}
