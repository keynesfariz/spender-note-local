import type { ComponentProps } from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { DateRangePicker } from "@/components/date-picker"
import { Button } from "@/components/ui/button"
import { yearMonthToDateRange } from "@/lib/format"

export function isCurrentMonthRange(
  activeRange: { from: string; to: string },
  todayStr: string,
  isAllDates: boolean
): boolean {
  if (isAllDates) return false
  const currentMonth = yearMonthToDateRange(todayStr.slice(0, 7))
  if (!currentMonth) return false
  return (
    activeRange.from === currentMonth.from && activeRange.to === currentMonth.to
  )
}

export function ThisMonthButton({
  todayStr,
  onSelectRange,
  isActive,
  variant,
  size,
}: {
  todayStr: string
  onSelectRange: (range: { from: string; to: string }) => void
  isActive?: boolean
  variant?: ComponentProps<typeof Button>["variant"]
  size?: ComponentProps<typeof Button>["size"]
}) {
  const resolvedVariant =
    variant ?? (isActive ? "secondary" : "ghost")

  return (
    <Button
      type="button"
      variant={resolvedVariant}
      size={size}
      aria-pressed={isActive}
      onClick={() => {
        const range = yearMonthToDateRange(todayStr.slice(0, 7))
        if (range) onSelectRange(range)
      }}
    >
      This Month
    </Button>
  )
}

export function AllDatesButton({
  onToggle,
  isActive,
  variant,
  size,
  label = "All dates",
}: {
  onToggle: () => void
  isActive?: boolean
  variant?: ComponentProps<typeof Button>["variant"]
  size?: ComponentProps<typeof Button>["size"]
  label?: string
}) {
  const resolvedVariant = variant ?? (isActive ? "secondary" : "ghost")

  return (
    <Button
      type="button"
      variant={resolvedVariant}
      size={size}
      aria-pressed={isActive}
      onClick={onToggle}
    >
      {label}
    </Button>
  )
}

export function TransactionDateNavigation({
  isAllDates,
  todayStr,
  handleShiftRange,
  activeRange,
  updateRange,
  handleToggleAllDates,
}: {
  isAllDates: boolean
  todayStr: string
  handleShiftRange: (direction: -1 | 1) => void
  activeRange: { from: string; to: string }
  updateRange: (range: { from: string; to: string }) => void
  handleToggleAllDates: () => void
}) {
  const isThisMonth = isCurrentMonthRange(activeRange, todayStr, isAllDates)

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

        <ThisMonthButton
          todayStr={todayStr}
          onSelectRange={updateRange}
          isActive={isThisMonth}
        />

        <AllDatesButton
          isActive={isAllDates}
          onToggle={handleToggleAllDates}
        />
      </div>
    </div>
  )
}
