"use client"

import { useState, type SubmitEvent } from "react"

import { AssistantComposer } from "./assistant-composer"
import { AssistantEmptyState } from "./assistant-empty-state"
import { MessageBubble } from "./message-bubble"
import { ThreadSidebar } from "./thread-sidebar"
import { useAssistantChat } from "./use-assistant-chat"

export function AssistantView() {
  const [prompt, setPrompt] = useState("")
  const {
    threads,
    activeId,
    setSelectedId,
    displayMessages,
    isLoading,
    error,
    sendPrompt,
    stop,
    createNewThread,
    removeThread,
  } = useAssistantChat()

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    const next = prompt.trim()
    if (!next) return
    setPrompt("")
    void sendPrompt(next)
  }

  return (
    <div className="grid min-h-140 grid-cols-1 gap-4 md:grid-cols-4">
      <div className="md:col-span-1">
        <ThreadSidebar
          threads={threads}
          activeId={activeId}
          onSelect={setSelectedId}
          onNew={() => void createNewThread()}
          onDelete={(id) => void removeThread(id)}
        />
      </div>

      <section className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-4 md:col-span-3">
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto">
          {displayMessages.length === 0 ? (
            <AssistantEmptyState
              disabled={isLoading}
              onSelectPrompt={(starter) => void sendPrompt(starter)}
            />
          ) : (
            displayMessages.map((message, index) => (
              <MessageBubble
                key={message.id}
                message={message}
                streaming={
                  isLoading &&
                  message.role === "assistant" &&
                  index === displayMessages.length - 1
                }
                onRerun={
                  isLoading
                    ? undefined
                    : (target) => void sendPrompt(target.content)
                }
              />
            ))
          )}
          {error && (
            <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
        </div>

        <AssistantComposer
          prompt={prompt}
          isLoading={isLoading}
          onPromptChange={setPrompt}
          onSubmit={handleSubmit}
          onStop={stop}
        />
      </section>
    </div>
  )
}
