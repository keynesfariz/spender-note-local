"use client"

import { Button } from "@/components/ui/button"

const STARTER_PROMPTS = [
  "Which categories did I use least?",
  "Compare this month with last month",
  "Show my untagged transactions",
  "How could I reduce spending?",
]

export function AssistantEmptyState({
  disabled,
  onSelectPrompt,
}: {
  disabled: boolean
  onSelectPrompt: (prompt: string) => void
}) {
  return (
    <div className="my-auto flex flex-col items-center gap-4 py-12 text-center">
      <div className="space-y-1">
        <h2 className="text-lg font-medium">Ask about your spending</h2>
        <p className="text-sm text-muted-foreground">
          Answers are computed locally from your ledger with verified transaction
          links.
        </p>
      </div>
      <div className="flex max-w-xl flex-wrap justify-center gap-2">
        {STARTER_PROMPTS.map((starter) => (
          <Button
            key={starter}
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => onSelectPrompt(starter)}
          >
            {starter}
          </Button>
        ))}
      </div>
    </div>
  )
}
