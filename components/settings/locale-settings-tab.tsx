"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState, type SubmitEvent } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { updateLocaleSettingsApi } from "@/lib/api/settings"
import type {
  DecimalSeparator,
  SavedSettingsView,
  ThousandSeparator,
} from "@/lib/api/types.generated"
import {
  DEFAULT_NUMBER_FORMAT,
  resolveSeparatorSelection,
  toNumberFormatConfig,
  type NumberFormatConfig,
} from "@/lib/number-format"
import { buildSwapNotice, NumberFormatSection } from "./number-format-fields"
import { SettingsSelectField, type SelectOption } from "./settings-select-field"

const LOCALE_INVALIDATION_KEYS = [
  "settings",
  "spending",
  "transactions",
  "triage",
  "accounts",
] as const

type CountryCatalogItem = SavedSettingsView["countryCatalog"][number]

function buildCountryItems(
  catalog: readonly CountryCatalogItem[],
  currency: string | null,
  filterByCurrency: boolean
): SelectOption[] {
  const items = filterByCurrency
    ? catalog.filter((c) => c.currency === currency)
    : catalog
  return items.map((c) => ({
    value: c.code,
    label: `${c.name} (${c.currency})`,
  }))
}

function buildTimezoneItems(
  timezones: readonly string[],
  selectedTimezone: string
): SelectOption[] {
  const base = timezones.map((tz) => ({ value: tz, label: tz }))
  if (
    selectedTimezone &&
    !base.some((item) => item.value === selectedTimezone)
  ) {
    base.push({ value: selectedTimezone, label: selectedTimezone })
  }
  return base
}

function getCurrencyLockHint(
  currencyLocked: boolean,
  currency: string | null,
  hasSelectedCountry: boolean
): string {
  if (!currencyLocked) {
    return "Currency is derived from your country and locks once accounts or transactions exist."
  }
  const suffix = hasSelectedCountry
    ? "Timezone and number separators remain editable."
    : "Select a matching country or add its country file."
  return `Currency (${currency}) is locked because accounts or transactions exist. ${suffix}`
}

function UnsupportedCountryNotice({
  savedCountryCode,
  currencyLocked,
  currency,
}: {
  savedCountryCode: string
  currencyLocked: boolean
  currency: string | null
}) {
  return (
    <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
      Saved country <strong>{savedCountryCode}</strong> is not present in{" "}
      <code>countries/</code>.{" "}
      {currencyLocked
        ? `Add countries/${savedCountryCode}.json to keep using ${currency}.`
        : `Select an available country below or add countries/${savedCountryCode}.json.`}
    </p>
  )
}

function normalizeLocaleSettings(settings: SavedSettingsView | undefined) {
  if (!settings) {
    return {
      catalog: [] as readonly CountryCatalogItem[],
      savedCountryCode: "",
      savedTimezone: "",
      savedNumberFormat: DEFAULT_NUMBER_FORMAT,
      currency: null as string | null,
      currencyLocked: false,
      hasUnsupportedSavedCountry: false,
    }
  }
  const savedCountryCode = (settings.country_code ?? "").trim().toUpperCase()
  const hasUnsupportedSavedCountry =
    savedCountryCode !== "" &&
    !settings.countryCatalog.some((c) => c.code === savedCountryCode)
  return {
    catalog: settings.countryCatalog,
    savedCountryCode,
    savedTimezone: settings.timezone ?? "",
    savedNumberFormat: toNumberFormatConfig(settings),
    currency: settings.currency,
    currencyLocked: settings.currencyLocked,
    hasUnsupportedSavedCountry,
  }
}

function canRepairLockedCountrySelection(
  catalog: readonly CountryCatalogItem[],
  currency: string | null,
  currencyLocked: boolean,
  hasSelectedCountry: boolean
) {
  if (!currencyLocked || hasSelectedCountry) return false
  return catalog.some((c) => c.currency === currency)
}

function resolveLocaleSelection(
  catalog: readonly CountryCatalogItem[],
  countryCode: string,
  timezone: string,
  currency: string | null,
  currencyLocked: boolean
) {
  const selectedCountry = catalog.find((c) => c.code === countryCode)
  const hasSelectedCountry = Boolean(selectedCountry)
  const canRepairLockedCountry = canRepairLockedCountrySelection(
    catalog,
    currency,
    currencyLocked,
    hasSelectedCountry
  )
  return {
    selectedCountry,
    hasSelectedCountry,
    canRepairLockedCountry,
    countryDisabled: currencyLocked && !canRepairLockedCountry,
    countryValue: hasSelectedCountry ? countryCode : null,
    timezoneValue: hasSelectedCountry ? timezone || null : null,
  }
}

function resolveSaveCurrency(
  currencyLocked: boolean,
  currency: string | null,
  selectedCountry: CountryCatalogItem | undefined
): string | undefined {
  if (currencyLocked) return currency ?? undefined
  return selectedCountry?.currency
}

function useCountryAndTimezoneDraft(
  catalog: readonly CountryCatalogItem[],
  savedCountryCode: string,
  savedTimezone: string
) {
  const [countryDraft, setCountryDraft] = useState<string | null>(null)
  const [timezoneDraft, setTimezoneDraft] = useState<string | null>(null)

  function selectCountry(value: string | null) {
    const code = value ?? ""
    setCountryDraft(code)
    const match = catalog.find((country) => country.code === code)
    if (match) setTimezoneDraft(match.defaultTimezone)
  }

  return {
    countryCode: (countryDraft ?? savedCountryCode).trim().toUpperCase(),
    timezone: timezoneDraft ?? savedTimezone,
    selectCountry,
    selectTimezone: (value: string | null) => setTimezoneDraft(value ?? ""),
  }
}

function LocaleSettingsForm({
  catalog,
  savedCountryCode,
  savedTimezone,
  savedNumberFormat,
  currency,
  currencyLocked,
  isSaving,
  onSave,
}: {
  catalog: readonly CountryCatalogItem[]
  savedCountryCode: string
  savedTimezone: string
  savedNumberFormat: NumberFormatConfig
  currency: string | null
  currencyLocked: boolean
  isSaving: boolean
  onSave: (payload: {
    country_code: string
    timezone: string | undefined
    currency: string | undefined
    thousand_separator: ThousandSeparator
    decimal_separator: DecimalSeparator
  }) => void
}) {
  const { countryCode, timezone, selectCountry, selectTimezone } =
    useCountryAndTimezoneDraft(catalog, savedCountryCode, savedTimezone)
  const [numberFormatDraft, setNumberFormatDraft] =
    useState<NumberFormatConfig | null>(null)
  const [swapNotice, setSwapNotice] = useState<string | null>(null)

  const activeNumberFormat = numberFormatDraft ?? savedNumberFormat
  const {
    selectedCountry,
    hasSelectedCountry,
    canRepairLockedCountry,
    countryDisabled,
    countryValue,
    timezoneValue,
  } = resolveLocaleSelection(
    catalog,
    countryCode,
    timezone,
    currency,
    currencyLocked
  )

  const countryItems = buildCountryItems(
    catalog,
    currency,
    canRepairLockedCountry
  )

  const timezoneItems = selectedCountry
    ? buildTimezoneItems(selectedCountry.timezones, timezone)
    : []

  function handleSelectSeparator(
    field: "thousand" | "decimal",
    value: ThousandSeparator | DecimalSeparator
  ) {
    const { next, swappedField } = resolveSeparatorSelection(
      activeNumberFormat,
      field,
      value
    )
    setNumberFormatDraft(next)
    setSwapNotice(buildSwapNotice(swappedField, next))
  }

  function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!countryCode) return
    onSave({
      country_code: countryCode,
      timezone: timezone || undefined,
      currency: resolveSaveCurrency(currencyLocked, currency, selectedCountry),
      thousand_separator: activeNumberFormat.thousandSeparator,
      decimal_separator: activeNumberFormat.decimalSeparator,
    })
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
      <SettingsSelectField
        label="Country"
        items={countryItems}
        value={countryValue}
        placeholder="Select country..."
        disabled={countryDisabled}
        onValueChange={selectCountry}
      />

      <SettingsSelectField
        label="Timezone"
        items={timezoneItems}
        value={timezoneValue}
        placeholder="Select timezone..."
        disabled={!hasSelectedCountry}
        onValueChange={selectTimezone}
      />

      <NumberFormatSection
        config={activeNumberFormat}
        swapNotice={swapNotice}
        onSelectSeparator={handleSelectSeparator}
      />

      <div className="flex flex-wrap items-center justify-between gap-4 sm:col-span-2">
        <p className="text-xs text-muted-foreground">
          {getCurrencyLockHint(currencyLocked, currency, hasSelectedCountry)}
        </p>
        <Button
          type="submit"
          size="sm"
          disabled={!hasSelectedCountry || isSaving}
        >
          {isSaving ? "Saving..." : "Save locale"}
        </Button>
      </div>
    </form>
  )
}

export function LocaleSettingsTab({
  settings,
}: {
  settings: SavedSettingsView | undefined
}) {
  const queryClient = useQueryClient()
  const [localeMessage, setLocaleMessage] = useState<string | null>(null)

  const {
    catalog,
    savedCountryCode,
    savedTimezone,
    savedNumberFormat,
    currency,
    currencyLocked,
    hasUnsupportedSavedCountry,
  } = normalizeLocaleSettings(settings)

  const localeMutation = useMutation({
    mutationFn: updateLocaleSettingsApi,
    onSuccess: () => {
      setLocaleMessage("Locale settings saved.")
      for (const key of LOCALE_INVALIDATION_KEYS) {
        void queryClient.invalidateQueries({ queryKey: [key] })
      }
    },
    onError: (err) => {
      setLocaleMessage(
        err instanceof Error ? err.message : "Failed to save locale."
      )
    },
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Country, Timezone &amp; Currency</CardTitle>
        <CardDescription>
          All monthly reports and account balances use your selected
          country&apos;s IANA timezone and ISO 4217 currency.
        </CardDescription>
        {currency && (
          <CardAction>
            <Badge variant="secondary" className="font-mono">
              {currency}
            </Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {hasUnsupportedSavedCountry && (
          <UnsupportedCountryNotice
            savedCountryCode={savedCountryCode}
            currencyLocked={currencyLocked}
            currency={currency}
          />
        )}

        <LocaleSettingsForm
          catalog={catalog}
          savedCountryCode={savedCountryCode}
          savedTimezone={savedTimezone}
          savedNumberFormat={savedNumberFormat}
          currency={currency}
          currencyLocked={currencyLocked}
          isSaving={localeMutation.isPending}
          onSave={(payload) => localeMutation.mutate(payload)}
        />

        {localeMessage && <p className="text-sm">{localeMessage}</p>}
      </CardContent>
    </Card>
  )
}
