"use client"

import { FieldLegend, FieldSet } from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import type {
  DecimalSeparator,
  ThousandSeparator,
} from "@/lib/api/types.generated"
import { formatMinorCurrency } from "@/lib/format"
import type { NumberFormatConfig } from "@/lib/number-format"

const THOUSAND_SEPARATOR_OPTIONS: readonly {
  value: ThousandSeparator
  label: string
}[] = [
  { value: ",", label: "Comma (,)" },
  { value: ".", label: "Dot (.)" },
  { value: " ", label: "Space ( )" },
  { value: "'", label: "Apostrophe (')" },
  { value: "", label: "None" },
]

const DECIMAL_SEPARATOR_OPTIONS: readonly {
  value: DecimalSeparator
  label: string
}[] = [
  { value: ".", label: "Dot (.)" },
  { value: ",", label: "Comma (,)" },
]

const SEPARATOR_LABELS: Readonly<Record<ThousandSeparator, string>> =
  Object.fromEntries(
    THOUSAND_SEPARATOR_OPTIONS.map((option) => [option.value, option.label])
  ) as Record<ThousandSeparator, string>

export function buildSwapNotice(
  swappedField: "thousand" | "decimal" | null,
  next: NumberFormatConfig
): string | null {
  if (swappedField === "decimal") {
    return `Decimal separator switched to ${SEPARATOR_LABELS[next.decimalSeparator]} to avoid a conflict.`
  }
  if (swappedField === "thousand") {
    return `Thousand separator switched to ${SEPARATOR_LABELS[next.thousandSeparator]} to avoid a conflict.`
  }
  return null
}

function SeparatorRadioField<Value extends string>({
  legend,
  name,
  value,
  options,
  onValueChange,
}: {
  legend: string
  name: string
  value: Value
  options: readonly { value: Value; label: string }[]
  onValueChange: (value: Value) => void
}) {
  return (
    <FieldSet className="gap-2.5">
      <FieldLegend variant="label" className="mb-0">
        {legend}
      </FieldLegend>
      <RadioGroup
        name={name}
        value={value}
        onValueChange={onValueChange}
        className="flex flex-wrap gap-2"
      >
        {options.map((option) => (
          <label
            key={option.label}
            className="flex cursor-pointer items-center gap-2 rounded-lg border border-input bg-background px-3 py-2 text-sm transition-colors hover:bg-muted/50 has-data-checked:border-primary/40 has-data-checked:bg-primary/5"
          >
            <RadioGroupItem value={option.value} />
            <span>{option.label}</span>
          </label>
        ))}
      </RadioGroup>
    </FieldSet>
  )
}

function NumberFormatPreview({
  config,
  swapNotice,
}: {
  config: NumberFormatConfig
  swapNotice: string | null
}) {
  return (
    <div
      aria-live="polite"
      className="space-y-1.5 rounded-lg border bg-muted/30 px-3.5 py-2.5 text-sm sm:col-span-2"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="text-xs font-medium text-muted-foreground">
          Preview
        </span>
        <span className="font-mono tabular-nums">
          {formatMinorCurrency(10000, "IDR", config)}
        </span>
        <span className="font-mono tabular-nums">
          {formatMinorCurrency(1000050, "USD", config)}
        </span>
      </div>
      {swapNotice && (
        <p className="text-xs text-muted-foreground">{swapNotice}</p>
      )}
    </div>
  )
}

export function NumberFormatSection({
  config,
  swapNotice,
  onSelectSeparator,
}: {
  config: NumberFormatConfig
  swapNotice: string | null
  onSelectSeparator: (
    field: "thousand" | "decimal",
    value: ThousandSeparator | DecimalSeparator
  ) => void
}) {
  return (
    <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
      <SeparatorRadioField
        legend="Thousand separator"
        name="thousand_separator"
        value={config.thousandSeparator}
        options={THOUSAND_SEPARATOR_OPTIONS}
        onValueChange={(value) => onSelectSeparator("thousand", value)}
      />

      <SeparatorRadioField
        legend="Decimal separator"
        name="decimal_separator"
        value={config.decimalSeparator}
        options={DECIMAL_SEPARATOR_OPTIONS}
        onValueChange={(value) => onSelectSeparator("decimal", value)}
      />

      <NumberFormatPreview config={config} swapNotice={swapNotice} />
    </div>
  )
}
