"use client"

import { CircleAlertIcon, Loader2Icon, SparklesIcon } from "lucide-react"

import { IconTooltip } from "@/components/icon-tooltip"
import { Button } from "@/components/ui/button"

export function MagicEnrichControl({
  isEnriching,
  disabled = false,
  onClick,
  description,
  statusMessage,
}: {
  isEnriching: boolean
  disabled?: boolean
  onClick: () => void
  description: string
  statusMessage?: string | null
}) {
  const tooltipLabel = statusMessage || description
  return (
    <div className="flex shrink-0 items-center gap-1">
      <MagicEnrichButton
        isEnriching={isEnriching}
        disabled={disabled}
        onClick={onClick}
      />
      <IconTooltip label={tooltipLabel}>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className={statusMessage ? "text-primary" : "text-muted-foreground"}
          aria-label={tooltipLabel}
        >
          <CircleAlertIcon className="size-4" aria-hidden="true" />
        </Button>
      </IconTooltip>
    </div>
  )
}

function MagicEnrichButton({
  isEnriching,
  disabled = false,
  onClick,
}: {
  isEnriching: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled || isEnriching}
      onClick={onClick}
    >
      {isEnriching ? (
        <>
          <span className="mr-1.5 animate-spin">
            <Loader2Icon className="size-3.5" />
          </span>
          Suggesting...
        </>
      ) : (
        <>
          <SparklesIcon className="mr-1.5 size-3.5" />
          Suggest fields
        </>
      )}
    </Button>
  )
}
