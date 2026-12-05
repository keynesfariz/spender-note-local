import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { DateRangePicker } from "@/components/date-picker"
import { Button } from "@/components/ui/button"

export function TransactionDateNavigation({
  isAllDates,
  handleShiftRange,
  activeRange,
  updateRange,
  handleToggleAllDates,
}: {
  isAllDates: boolean
  handleShiftRange: (direction: -1 | 1) => void
  activeRange: { from: string; to: string }
  updateRange: (range: { from: string; to: string }) => void
  handleToggleAllDates: () => void
}) {
  return (
    <div className="transaction-date-navigation flex flex-wrap items-center gap-2">
      <div
        role="group"
        aria-label="Date range"
        className="flex flex-wrap items-center gap-1 rounded-4xl border border-border bg-card p-1"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={isAllDates}
          aria-label="Previous date range"
          onClick={() => handleShiftRange(-1)}
        >
          <ChevronLeftIcon className="size-4" />
        </Button>

        <DateRangePicker
          from={activeRange.from}
          to={activeRange.to}
          onChange={updateRange}
        />

        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={isAllDates}
          aria-label="Next date range"
          onClick={() => handleShiftRange(1)}
        >
          <ChevronRightIcon className="size-4" />
        </Button>

        <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />

        <Button
          type="button"
          variant={isAllDates ? "secondary" : "ghost"}
          aria-pressed={isAllDates}
          onClick={handleToggleAllDates}
        >
          All dates
        </Button>
      </div>
    </div>
  )
}
