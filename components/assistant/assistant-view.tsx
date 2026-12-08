"use client"

import { useEffect, useRef, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import {
  createAssistantThread,
  deleteAssistantThread,
  getAssistantThread,
  listAssistantThreads,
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

// fallow-ignore-next-line complexity
export function AssistantView() {
  const [threads, setThreads] = useState<AssistantThread[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [messages, setMessages] = useState<AssistantMessage[]>([])
  const [prompt, setPrompt] = useState("")
  const [streaming, setStreaming] = useState(false)
  const [streamText, setStreamText] = useState("")
  const [toolStatuses, setToolStatuses] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [liveArtifacts, setLiveArtifacts] = useState<AssistantToolArtifact[]>([])
  const abortRef = useRef<AbortController | null>(null)
  const activeIdRef = useRef<string | null>(null)

  useEffect(() => {
    void listAssistantThreads().then((items) => {
      setThreads(items)
      if (items[0]) {
        setActiveId(items[0].id)
        activeIdRef.current = items[0].id
        void getAssistantThread(items[0].id).then((thread) => setMessages(thread.messages ?? []))
      }
    }).catch((err) => setError(err instanceof Error ? err.message : "Failed to load threads"))
  }, [])

  async function selectThread(id: string) {
    abortRef.current?.abort()
    setStreaming(false)
    setActiveId(id)
    activeIdRef.current = id
    setError(null)
    try {
      const thread = await getAssistantThread(id)
      setMessages(thread.messages ?? [])
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load thread")
    }
  }

  async function newThread() {
    try {
      const thread = await createAssistantThread()
      setThreads((prev) => [thread, ...prev])
      setActiveId(thread.id)
      activeIdRef.current = thread.id
      setMessages([])
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create thread")
    }
  }

  async function removeThread(id: string) {
    try {
      await deleteAssistantThread(id)
      const remaining = threads.filter((thread) => thread.id !== id)
      setThreads(remaining)
      if (activeId === id) {
        setActiveId(remaining[0]?.id ?? null)
        activeIdRef.current = remaining[0]?.id ?? null
        setMessages([])
        if (remaining[0]) await selectThread(remaining[0].id)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete thread")
    }
  }

  async function runPrompt(rawPrompt: string, rerunMessageId?: string) {
    let threadId = activeId
    if (!threadId) {
      try {
        const thread = await createAssistantThread()
        threadId = thread.id
        setThreads((prev) => [thread, ...prev])
        setActiveId(thread.id)
          activeIdRef.current = thread.id
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to create thread")
        return
      }
    }
    const text = rawPrompt.trim()
    if (!text) return
    const now = new Date().toISOString()
    setMessages((prev) => [
      ...prev,
      { id: `pending-${Date.now()}`, threadId, role: "user", content: text, artifactsJson: "", createdAt: now },
    ])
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
      const response = await sendAssistantMessage(threadId, text, rerunMessageId, controller.signal)
      await parseAssistantSSE(response, (event) => {
        if (event.type === "token") {
          setStreamText((prev) => prev + (event.data.delta ?? ""))
        } else if (event.type === "tool_status") {
          setToolStatuses((prev) => [...prev, event.data.name ?? "Tool"])
        } else if (event.type === "tool_artifact") {
          setLiveArtifacts((prev) => [...prev, event.data])
        } else if (event.type === "error") {
          setError(event.data.message ?? "Assistant request failed")
        } else if (event.type === "done") {
          setStreaming(false)
          if (activeIdRef.current === threadId) {
            void getAssistantThread(threadId).then((thread) => setMessages(thread.messages ?? []))
          }
        }
      }, controller.signal)
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : "Assistant request failed")
      }
    } finally {
      setStreaming(false)
    }
  }

  const streamingMessage: AssistantMessage | null = streaming
    ? {
        id: "streaming",
        threadId: activeId ?? "",
        role: "assistant",
        content: streamText,
        artifactsJson: JSON.stringify(liveArtifacts),
        createdAt: new Date().toISOString(),
      }
    : null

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
          {messages.length === 0 && !streaming ? (
            <div className="flex h-full min-h-64 flex-col items-center justify-center gap-4 text-center">
              <div>
                <h1 className="text-xl font-semibold">Ask about your spending</h1>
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
              {messages.map((message) => (
                <MessageBubble
                  key={message.id}
                  message={message}
                  onRerun={(rerunPrompt) => void runPrompt(rerunPrompt)}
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
        {error && <p className="px-4 text-sm text-destructive" role="alert">{error}</p>}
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
