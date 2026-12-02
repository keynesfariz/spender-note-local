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
    <div className="flex flex-wrap items-center gap-2">
      <div
        role="group"
        aria-label="Date range"
        className="flex flex-wrap items-center gap-1 rounded-4xl border border-border bg-summary p-1"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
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
          className="h-8 border-transparent bg-transparent px-3 shadow-none hover:bg-card/70"
        />

        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          disabled={isAllDates}
          aria-label="Next date range"
          onClick={() => handleShiftRange(1)}
        >
          <ChevronRightIcon className="size-4" />
        </Button>

        <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />

        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-pressed={isAllDates}
          className={
            isAllDates
              ? "bg-card px-3 text-foreground hover:bg-card"
              : "px-3 text-muted-foreground"
          }
          onClick={handleToggleAllDates}
        >
          All dates
        </Button>
      </div>
    </div>
  )
}
