import { AlertTriangleIcon } from "lucide-react"
import { memo, type ReactNode } from "react"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { useNumberFormat } from "@/hooks/use-number-format"
import { formatMinorCurrency } from "@/lib/format"
import { type ParsedManualImportRow } from "@/lib/manual-import"
import { type NumberFormatConfig } from "@/lib/number-format"

function WarningPill({
  title,
  srText,
  children,
}: {
  title: string
  srText: string
  children: ReactNode
}) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-warning-border bg-warning px-2 py-0.5 text-xs font-medium text-warning-foreground"
      title={title}
    >
      <AlertTriangleIcon className="size-3 shrink-0" aria-hidden="true" />
      <span className="sr-only">{srText}</span>
      <span>{children}</span>
    </span>
  )
}

function getRowClassName(valid: boolean, hasWarning: boolean): string | undefined {
  if (!valid) return "bg-destructive/5 text-muted-foreground"
  if (hasWarning) return "bg-warning/40"
  return undefined
}

function PreviewRowCategoryCell({
  row,
  hasCategoryFallback,
  hasDroppedTags,
}: {
  row: ParsedManualImportRow
  hasCategoryFallback: boolean
  hasDroppedTags: boolean
}) {
  return (
    <td className="px-3 py-2.5 align-top">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="outline">{row.resolvedCategory}</Badge>
        {hasCategoryFallback && (
          <WarningPill
            title={`Unmatched category "${row.rawCategory}" defaulted to ${row.resolvedCategory}`}
            srText={`Unmatched category defaulted to ${row.resolvedCategory};`}
          >
            was &ldquo;{row.rawCategory}&rdquo;
          </WarningPill>
        )}
        {row.matchedTags.map((tag) => (
          <Badge key={tag} variant="secondary">
            {tag}
          </Badge>
        ))}
        {hasDroppedTags && (
          <WarningPill
            title={`Unmatched tags dropped: ${row.droppedTags.join(", ")}`}
            srText="Unmatched tags"
          >
            dropped: {row.droppedTags.join(", ")}
          </WarningPill>
        )}
      </div>
    </td>
  )
}

function PreviewRowRemarkCell({ row }: { row: ParsedManualImportRow }) {
  return (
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
  )
}

function getCheckboxLabel(row: ParsedManualImportRow): string {
  return row.remark
    ? `Select ${row.remark} (row ${row.index + 1})`
    : `Select row ${row.index + 1}`
}

function formatRowAmount(
  row: ParsedManualImportRow,
  numberFormat: NumberFormatConfig
): string {
  return row.valid
    ? formatMinorCurrency(row.amountMinor, row.currency, numberFormat)
    : `${row.amountDisplay} ${row.currency}`
}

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
  const numberFormat = useNumberFormat()
  const hasCategoryFallback = !row.categoryMatched && Boolean(row.rawCategory)
  const hasDroppedTags = row.droppedTags.length > 0
  const hasWarning = row.valid && (hasCategoryFallback || hasDroppedTags)

  return (
    <tr className={getRowClassName(row.valid, hasWarning)}>
      <td className="px-3 py-2.5 align-top">
        <Checkbox
          aria-label={getCheckboxLabel(row)}
          checked={isChecked}
          disabled={disabled || !row.valid}
          onCheckedChange={(checked) => onToggle(row.index, Boolean(checked))}
        />
      </td>
      <td className="px-3 py-2.5 align-top text-xs whitespace-nowrap tabular-nums">
        {row.dateDisplay}
      </td>
      <PreviewRowRemarkCell row={row} />
      <td className="px-3 py-2.5 align-top">
        <Badge variant={row.kind === "income" ? "secondary" : "outline"}>
          {row.kind}
        </Badge>
      </td>
      <PreviewRowCategoryCell
        row={row}
        hasCategoryFallback={hasCategoryFallback}
        hasDroppedTags={hasDroppedTags}
      />
      <td className="px-3 py-2.5 text-right align-top font-medium whitespace-nowrap tabular-nums">
        {formatRowAmount(row, numberFormat)}
      </td>
    </tr>
  )
})
