"use client"

import { PlusIcon, Trash2Icon } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { AssistantThread } from "@/lib/api/assistant"

export function ThreadSidebar({
  threads,
  activeId,
  onNew,
  onSelect,
  onDelete,
}: {
  threads: AssistantThread[]
  activeId: string | null
  onNew: () => void
  onSelect: (id: string) => void
  onDelete: (id: string) => void
}) {
  return (
    <aside className="flex min-h-0 flex-col border-b border-border p-3 sm:border-r sm:border-b-0 sm:p-4">
      <Button onClick={onNew} size="sm" className="w-full">
        <PlusIcon data-icon="inline-start" />
        New chat
      </Button>
      <div className="mt-3 flex gap-2 overflow-x-auto sm:flex-col">
        {threads.map((thread) => (
          <div
            key={thread.id}
            className={`flex min-w-48 items-center rounded-lg border p-1 ${
              activeId === thread.id
                ? "border-primary bg-muted"
                : "border-transparent"
            }`}
          >
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-w-0 flex-1 justify-start"
              onClick={() => onSelect(thread.id)}
            >
              <span className="truncate">{thread.title}</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`Delete ${thread.title}`}
              onClick={() => onDelete(thread.id)}
            >
              <Trash2Icon />
            </Button>
          </div>
        ))}
      </div>
    </aside>
  )
}
