"use client"

import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { useNumberFormat } from "@/hooks/use-number-format"
import type { AssistantToolArtifact } from "@/lib/api/assistant"
import { formatMinorCurrency } from "@/lib/format"
import type { NumberFormatConfig } from "@/lib/number-format"

function PreviewRows({
  rows,
  numberFormat,
}: {
  rows: AssistantToolArtifact["previewRows"]
  numberFormat: NumberFormatConfig
}) {
  if (!rows?.length) return null
  return (
    <div className="flex flex-col gap-1">
      {rows.slice(0, 5).map((row) => (
        <div key={row.id} className="flex justify-between gap-3 text-xs">
          <span className="truncate">{row.remark}</span>
          <span className="shrink-0 tabular-nums">
            {formatMinorCurrency(row.amountMinor, row.currency, numberFormat)}
          </span>
        </div>
      ))}
    </div>
  )
}

function DeepLinkAction({ deepLink }: { deepLink?: string }) {
  if (!deepLink) return null
  return (
    <a
      href={deepLink}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonVariants({ variant: "outline", size: "sm" })}
    >
      Open in Transactions
    </a>
  )
}

export function ToolPreviewCard({
  artifact,
}: {
  artifact: AssistantToolArtifact
}) {
  const numberFormat = useNumberFormat()

  return (
    <div className="mt-3 flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <Badge variant="secondary">{artifact.toolSummary}</Badge>
        {artifact.totalCount !== undefined && (
          <span className="text-xs text-muted-foreground">
            {artifact.totalCount} matching
          </span>
        )}
      </div>
      <PreviewRows rows={artifact.previewRows} numberFormat={numberFormat} />
      <DeepLinkAction deepLink={artifact.deepLink} />
    </div>
  )
}
