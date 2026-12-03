import { AlertTriangleIcon } from "lucide-react"
import { memo } from "react"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { formatMinorCurrency } from "@/lib/format"
import { type ParsedManualImportRow } from "@/lib/manual-import"

export const ImportPreviewRow = memo(function ImportPreviewRow({
  row,
  isChecked,
  disabled,
  onToggle,
}: {
  row: ParsedManualImportRow
  isChecked: boolean
  disabled: boolean
  onToggle: (index: number, checked: boolean) => void
}) {
  const hasCategoryFallback = !row.categoryMatched && Boolean(row.rawCategory)
  const hasDroppedTags = row.droppedTags.length > 0
  const hasWarning = row.valid && (hasCategoryFallback || hasDroppedTags)

  return (
    <tr
      className={
        !row.valid
          ? "bg-destructive/5 text-muted-foreground"
          : hasWarning
            ? "bg-warning/40"
            : undefined
      }
    >
      <td className="px-3 py-2.5 align-top">
        <Checkbox
          aria-label={
            row.remark
              ? `Select ${row.remark} (row ${row.index + 1})`
              : `Select row ${row.index + 1}`
          }
          checked={isChecked}
          disabled={disabled || !row.valid}
          onCheckedChange={(checked) => onToggle(row.index, Boolean(checked))}
        />
      </td>
      <td className="px-3 py-2.5 align-top text-xs whitespace-nowrap tabular-nums">
        {row.dateDisplay}
      </td>
      <td className="px-3 py-2.5 align-top">
        <div className="flex flex-wrap items-center gap-1.5 font-medium text-foreground">
          <span>{row.remark}</span>
          {!row.valid && <Badge variant="destructive">Invalid</Badge>}
        </div>
        {row.note && (
          <div className="text-xs text-muted-foreground">{row.note}</div>
        )}
        {row.error && (
          <div className="mt-1 text-xs font-medium text-destructive">
            {row.error}
          </div>
        )}
      </td>
      <td className="px-3 py-2.5 align-top">
        <Badge variant={row.kind === "income" ? "secondary" : "outline"}>
          {row.kind}
        </Badge>
      </td>
      <td className="px-3 py-2.5 align-top">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline">{row.resolvedCategory}</Badge>
          {hasCategoryFallback && (
            <span
              className="inline-flex items-center gap-1 rounded-full border border-warning-border bg-warning px-2 py-0.5 text-xs font-medium text-warning-foreground"
              title={`Unmatched category "${row.rawCategory}" defaulted to ${row.resolvedCategory}`}
            >
              <AlertTriangleIcon
                className="size-3 shrink-0"
                aria-hidden="true"
              />
              <span className="sr-only">
                Unmatched category defaulted to {row.resolvedCategory};
              </span>
              <span>was &ldquo;{row.rawCategory}&rdquo;</span>
            </span>
          )}
          {row.matchedTags.map((tag) => (
            <Badge key={tag} variant="secondary">
              {tag}
            </Badge>
          ))}
          {hasDroppedTags && (
            <span
              className="inline-flex items-center gap-1 rounded-full border border-warning-border bg-warning px-2 py-0.5 text-xs font-medium text-warning-foreground"
              title={`Unmatched tags dropped: ${row.droppedTags.join(", ")}`}
            >
              <AlertTriangleIcon
                className="size-3 shrink-0"
                aria-hidden="true"
              />
              <span className="sr-only">Unmatched tags</span>
              <span>dropped: {row.droppedTags.join(", ")}</span>
            </span>
          )}
        </div>
      </td>
      <td className="px-3 py-2.5 text-right align-top font-medium whitespace-nowrap tabular-nums">
        {row.valid
          ? formatMinorCurrency(row.amountMinor, row.currency)
          : `${row.amountDisplay} ${row.currency}`}
      </td>
    </tr>
  )
})
