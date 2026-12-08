"use client"

import { RotateCcwIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { AssistantMessage, AssistantToolArtifact } from "@/lib/api/assistant"
import { ToolPreviewCard } from "./tool-preview-card"

function parseArtifacts(raw: string): AssistantToolArtifact[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function MessageBubble({
  message,
  streaming,
  onRerun,
}: {
  message: AssistantMessage | (Omit<AssistantMessage, "id" | "createdAt"> & { id: string; createdAt: string })
  streaming?: boolean
  onRerun?: (prompt: string) => void
}) {
  const assistant = message.role === "assistant"
  const artifacts = parseArtifacts(message.artifactsJson)
  return (
    <div className={`flex ${assistant ? "justify-start" : "justify-end"}`}>
      <div
        className={`max-w-[85%] rounded-lg border px-3 py-2 ${
          assistant ? "border-border bg-muted/40" : "border-primary/30 bg-primary/10"
        }`}
      >
        {streaming && <Badge variant="secondary">Streaming</Badge>}
        <p className="mt-1 whitespace-pre-wrap text-sm">{message.content}</p>
        {message.createdAt && (
          <div className="mt-2 flex items-center justify-between gap-3">
            <time className="text-xs text-muted-foreground">
              {new Date(message.createdAt).toLocaleString()}
            </time>
            {message.role === "user" && onRerun && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onRerun(message.content)}
              >
                <RotateCcwIcon data-icon="inline-start" />
                Re-run
              </Button>
            )}
          </div>
        )}
        {artifacts.map((artifact, index) => (
          <ToolPreviewCard key={`${artifact.deepLink ?? artifact.toolSummary}-${index}`} artifact={artifact} />
        ))}
      </div>
    </div>
  )
}
