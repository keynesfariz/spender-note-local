"use client"

import { memo } from "react"
import { RotateCcwIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { AssistantMessage } from "@/lib/api/assistant"
import { ToolPreviewCard } from "./tool-preview-card"

function MessageFooter({
  message,
  onRerun,
}: {
  message: AssistantMessage
  onRerun?: (message: AssistantMessage) => void
}) {
  if (!message.createdAt) return null
  return (
    <div className="mt-2 flex items-center justify-between gap-3">
      <time className="text-xs text-muted-foreground">
        {new Date(message.createdAt).toLocaleString()}
      </time>
      {message.role === "user" && onRerun && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onRerun(message)}
        >
          <RotateCcwIcon data-icon="inline-start" />
          Re-run
        </Button>
      )}
    </div>
  )
}

export const MessageBubble = memo(function MessageBubble({
  message,
  streaming,
  onRerun,
}: {
  message: AssistantMessage
  streaming?: boolean
  onRerun?: (message: AssistantMessage) => void
}) {
  const assistant = message.role === "assistant"
  const containerClass = assistant ? "justify-start" : "justify-end"
  const bubbleClass = assistant
    ? "border-border bg-muted/40"
    : "border-primary/30 bg-primary/10"

  return (
    <div className={`flex ${containerClass}`}>
      <div className={`max-w-3xl rounded-lg border px-3 py-2 ${bubbleClass}`}>
        {streaming && <Badge variant="secondary">Streaming</Badge>}
        <p className="mt-1 text-sm whitespace-pre-wrap">{message.content}</p>
        <MessageFooter message={message} onRerun={onRerun} />
        {message.artifacts.map((artifact, index) => (
          <ToolPreviewCard
            key={`${artifact.deepLink ?? artifact.toolSummary}-${index}`}
            artifact={artifact}
          />
        ))}
      </div>
    </div>
  )
})
