"use client"

import type { SubmitEvent } from "react"

import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"

export function AssistantComposer({
  prompt,
  isLoading,
  onPromptChange,
  onSubmit,
  onStop,
}: {
  prompt: string
  isLoading: boolean
  onPromptChange: (value: string) => void
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void
  onStop: () => void
}) {
  return (
    <form onSubmit={onSubmit} className="flex items-end gap-2 border-t pt-3">
      <Textarea
        value={prompt}
        onChange={(event) => onPromptChange(event.target.value)}
        placeholder="Ask about your spending, categories, tags, or trends..."
        rows={2}
        disabled={isLoading}
        className="min-h-11 resize-none"
      />
      {isLoading ? (
        <Button type="button" variant="outline" onClick={onStop}>
          Stop
        </Button>
      ) : (
        <Button type="submit" disabled={!prompt.trim()}>
          Send
        </Button>
      )}
    </form>
  )
}
