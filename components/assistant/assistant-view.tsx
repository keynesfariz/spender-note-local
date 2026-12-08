"use client"

import {
  useCallback,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react"
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import {
  assistantThreadQuery,
  assistantThreadsQueryKey,
  assistantThreadsQuery,
  createAssistantThreadMutation,
  deleteAssistantThreadMutation,
  parseAssistantSSE,
  sendAssistantMessage,
  type AssistantMessage,
  type AssistantThread,
  type AssistantToolArtifact,
} from "@/lib/api/assistant"
import { MessageBubble } from "./message-bubble"
import { ThreadSidebar } from "./thread-sidebar"

const STARTERS = [
  "Which categories did I use least?",
  "Compare this month with last month",
  "Show my untagged transactions",
  "How could I reduce spending?",
]
const EMPTY_THREADS: AssistantThread[] = []

async function refreshAssistantThreadAfterTurn(
  queryClient: QueryClient,
  threadId: string,
  signal: AbortSignal,
  activeIdRef: { current: string | null },
  setPendingMessage: Dispatch<SetStateAction<AssistantMessage | null>>
) {
  if (signal.aborted) return
  await Promise.all([
    queryClient.fetchQuery({
      ...assistantThreadQuery(threadId),
      staleTime: 0,
    }),
    queryClient.invalidateQueries({ queryKey: assistantThreadsQueryKey }),
  ])
  if (activeIdRef.current === threadId) setPendingMessage(null)
}

// fallow-ignore-next-line complexity
export function AssistantView() {
  const queryClient = useQueryClient()
  const threadsQuery = useQuery(assistantThreadsQuery())
  const threads = threadsQuery.data ?? EMPTY_THREADS
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const activeId = selectedId ?? threads[0]?.id ?? null
  const activeThreadQuery = useQuery({
    ...assistantThreadQuery(activeId ?? ""),
    enabled: activeId !== null,
  })
  const messages = activeThreadQuery.data?.messages ?? []
  const [prompt, setPrompt] = useState("")
  const [streaming, setStreaming] = useState(false)
  const [streamText, setStreamText] = useState("")
  const [toolStatuses, setToolStatuses] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [liveArtifacts, setLiveArtifacts] = useState<AssistantToolArtifact[]>(
    []
  )
  const [pendingMessage, setPendingMessage] = useState<AssistantMessage | null>(
    null
  )
  const abortRef = useRef<AbortController | null>(null)
  const activeIdRef = useRef<string | null>(null)
  const createThreadMutation = useMutation(
    createAssistantThreadMutation(queryClient)
  )
  const deleteThreadMutation = useMutation(
    deleteAssistantThreadMutation(queryClient)
  )

  function selectThread(id: string) {
    abortRef.current?.abort()
    setStreaming(false)
    setPendingMessage(null)
    setSelectedId(id)
    activeIdRef.current = id
    setError(null)
  }

  async function newThread() {
    try {
      const thread = await createThreadMutation.mutateAsync()
      setSelectedId(thread.id)
      activeIdRef.current = thread.id
      setPendingMessage(null)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create thread")
    }
  }

  async function removeThread(id: string) {
    try {
      await deleteThreadMutation.mutateAsync(id)
      const remaining = threads.filter((thread) => thread.id !== id)
      if (activeId === id) {
        abortRef.current?.abort()
        setStreaming(false)
        setSelectedId(remaining[0]?.id ?? null)
        activeIdRef.current = remaining[0]?.id ?? null
        setPendingMessage(null)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete thread")
    }
  }

  const createThread = createThreadMutation.mutateAsync
  const runPrompt = useCallback(
    async (rawPrompt: string, rerunMessageId?: string) => {
      let threadId = activeId
      if (!threadId) {
        try {
          const thread = await createThread()
          threadId = thread.id
          setSelectedId(thread.id)
          activeIdRef.current = thread.id
        } catch (err) {
          setError(
            err instanceof Error ? err.message : "Failed to create thread"
          )
          return
        }
      }
      const text = rawPrompt.trim()
      if (!text) return
      activeIdRef.current = threadId
      const now = new Date().toISOString()
      setPendingMessage({
        id: `pending-${now}`,
        threadId,
        role: "user",
        content: text,
        artifacts: [],
        createdAt: now,
      })
      setPrompt("")
      setStreaming(true)
      setStreamText("")
      setToolStatuses([])
      setLiveArtifacts([])
      setError(null)
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      try {
        const response = await sendAssistantMessage(
          threadId,
          text,
          rerunMessageId,
          controller.signal
        )
        await parseAssistantSSE(
          response,
          (event) => {
            if (
              controller.signal.aborted ||
              abortRef.current !== controller ||
              activeIdRef.current !== threadId
            ) {
              return
            }
            if (event.type === "token") {
              setStreamText((prev) => prev + (event.data.delta ?? ""))
            } else if (event.type === "tool_status") {
              setToolStatuses((prev) => [...prev, event.data.name ?? "Tool"])
            } else if (event.type === "tool_artifact") {
              setLiveArtifacts((prev) => [...prev, event.data])
            } else if (event.type === "error") {
              setError(event.data.message ?? "Assistant request failed")
              setToolStatuses([])
            } else if (event.type === "done") {
              setStreaming(false)
              setToolStatuses([])
            }
          },
          controller.signal
        )
        await refreshAssistantThreadAfterTurn(
          queryClient,
          threadId,
          controller.signal,
          activeIdRef,
          setPendingMessage
        )
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : "Assistant request failed"
          )
        }
      } finally {
        if (
          abortRef.current === controller &&
          activeIdRef.current === threadId
        ) {
          setStreaming(false)
          setToolStatuses([])
        }
      }
    },
    [activeId, createThread, queryClient]
  )

  const handleRerun = useCallback(
    (message: AssistantMessage) => {
      void runPrompt(message.content, message.id)
    },
    [runPrompt]
  )

  const streamingMessage: AssistantMessage | null = streaming
    ? {
        id: "streaming",
        threadId: activeId ?? "",
        role: "assistant",
        content: streamText,
        artifacts: liveArtifacts,
        createdAt: new Date().toISOString(),
      }
    : null
  const visibleMessages = [
    ...messages,
    ...(pendingMessage?.threadId === activeId ? [pendingMessage] : []),
  ]
  const visibleError =
    error ??
    (threadsQuery.error instanceof Error ? threadsQuery.error.message : null) ??
    (activeThreadQuery.error instanceof Error
      ? activeThreadQuery.error.message
      : null)

  return (
    <div className="mx-auto grid min-h-[calc(100vh-7rem)] max-w-6xl grid-cols-1 overflow-hidden rounded-xl border border-border bg-card sm:grid-cols-[220px_1fr]">
      <ThreadSidebar
        threads={threads}
        activeId={activeId}
        onNew={() => void newThread()}
        onSelect={(id) => void selectThread(id)}
        onDelete={(id) => void removeThread(id)}
      />
      <main className="flex min-h-0 flex-col">
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {visibleMessages.length === 0 && !streaming ? (
            <div className="flex h-full min-h-64 flex-col items-center justify-center gap-4 text-center">
              <div>
                <h1 className="text-xl font-semibold">
                  Ask about your spending
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Answers stay on this machine and use read-only ledger tools.
                </p>
              </div>
              <div className="grid w-full max-w-xl gap-2 sm:grid-cols-2">
                {STARTERS.map((starter) => (
                  <Button
                    key={starter}
                    type="button"
                    variant="outline"
                    onClick={() => void runPrompt(starter)}
                    className="h-auto whitespace-normal"
                  >
                    {starter}
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {visibleMessages.map((message) => (
                <MessageBubble
                  key={message.id}
                  message={message}
                  onRerun={handleRerun}
                />
              ))}
              {toolStatuses.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {toolStatuses.map((status, index) => (
                    <Badge key={`${status}-${index}`} variant="secondary">
                      Checking: {status}
                    </Badge>
                  ))}
                </div>
              )}
              {streamingMessage && (
                <MessageBubble message={streamingMessage} streaming />
              )}
            </div>
          )}
        </div>
        {visibleError && (
          <p className="px-4 text-sm text-destructive" role="alert">
            {visibleError}
          </p>
        )}
        <form
          className="flex gap-2 border-t border-border p-3"
          onSubmit={(event) => {
            event.preventDefault()
            void runPrompt(prompt)
          }}
        >
          <Textarea
            name="prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="Ask about spending, categories, tags, or transactions..."
            className="min-h-10 resize-none"
          />
          <Button type="submit" disabled={streaming || !prompt.trim()}>
            Send
          </Button>
        </form>
      </main>
    </div>
  )
}
