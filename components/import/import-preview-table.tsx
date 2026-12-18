import { Checkbox } from "@/components/ui/checkbox"
import { useNumberFormat } from "@/hooks/use-number-format"
import { ImportPreviewRow } from "./import-preview-row"
import { type ParsedManualImportRow } from "@/lib/manual-import"

export function ImportPreviewTable({
  allVisibleValidSelected,
  someVisibleValidSelected,
  importPending,
  visibleValidCount,
  toggleAllVisibleValid,
  rows,
  deselectedIndices,
  toggleRowSelection,
}: {
  allVisibleValidSelected: boolean
  someVisibleValidSelected: boolean
  importPending: boolean
  visibleValidCount: number
  toggleAllVisibleValid: (checked: boolean) => void
  rows: ParsedManualImportRow[]
  deselectedIndices: ReadonlySet<number>
  toggleRowSelection: (index: number, checked: boolean) => void
}) {
  const numberFormat = useNumberFormat()
  return (
    <div className="max-h-[60vh] overflow-auto rounded-2xl border">
      <table className="w-full text-sm">
        <thead className="sticky top-0 z-10 border-b bg-muted/95 text-left text-xs font-medium text-muted-foreground backdrop-blur-xs">
          <tr>
            <th className="w-10 px-3 py-2.5">
              <Checkbox
                aria-label={`Select all ${visibleValidCount} visible valid rows`}
                checked={allVisibleValidSelected}
                indeterminate={
                  someVisibleValidSelected && !allVisibleValidSelected
                }
                disabled={importPending || visibleValidCount === 0}
                onCheckedChange={(checked) =>
                  toggleAllVisibleValid(Boolean(checked))
                }
              />
            </th>
            <th className="px-3 py-2.5">Date</th>
            <th className="px-3 py-2.5">Description</th>
            <th className="px-3 py-2.5">Type</th>
            <th className="px-3 py-2.5">Category &amp; Tags</th>
            <th className="px-3 py-2.5 text-right">Amount</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row) => (
            <ImportPreviewRow
              key={row.index}
              row={row}
              disabled={importPending}
              numberFormat={numberFormat}
              isChecked={row.valid && !deselectedIndices.has(row.index)}
              onToggle={toggleRowSelection}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}
