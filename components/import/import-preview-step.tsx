import {
  AlertCircleIcon,
  AlertTriangleIcon,
  ArrowLeftIcon,
  ListChecksIcon,
} from "lucide-react"
import { useMemo } from "react"
import { useShallow } from "zustand/react/shallow"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { useNumberFormat } from "@/hooks/use-number-format"
import { getAccountTypeBadge } from "@/lib/account-type-badge"
import { getErrorMessage } from "@/lib/errors"
import { formatMinorCurrency } from "@/lib/format"
import type {
  ParsedManualImportRow,
  ParseManualImportResult,
} from "@/lib/manual-import"
import { useManualImportStore } from "@/stores/manual-import-store"
import { AccountSelect } from "./import-account-select"
import {
  computePreviewSummaryStats,
  getAttentionRows,
  getMismatchedCurrencies,
} from "./import-preview-helpers"
import { ImportPreviewTable } from "./import-preview-table"

type PreviewFilter = "all" | "attention"

interface ImportAccount {
  id: string
  name: string
  type: string
  currency: string
}

function pluralize(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural
}

function PreviewSummaryBar({
  summaryStats,
  totalRowsCount,
  attentionCount,
  previewFilter,
  onFilterChange,
}: {
  summaryStats: ReturnType<typeof computePreviewSummaryStats>
  totalRowsCount: number
  attentionCount: number
  previewFilter: PreviewFilter
  onFilterChange: (filter: PreviewFilter) => void
}) {
  const numberFormat = useNumberFormat()

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-summary px-4 py-3">
      <dl className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
        <div>
          <dt className="text-muted-foreground">Expenses</dt>
          <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
            {summaryStats.totals
              .map((t) =>
                formatMinorCurrency(t.expensesMinor, t.currency, numberFormat)
              )
              .join(" · ")}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Income</dt>
          <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
            {summaryStats.totals
              .map((t) =>
                formatMinorCurrency(t.incomeMinor, t.currency, numberFormat)
              )
              .join(" · ")}
          </dd>
        </div>
        {summaryStats.dateSpan && (
          <div>
            <dt className="text-muted-foreground">Date span</dt>
            <dd className="mt-0.5 font-mono text-sm font-medium tabular-nums">
              {summaryStats.dateSpan}
            </dd>
          </div>
        )}
      </dl>

      {attentionCount > 0 && (
        <div
          role="group"
          aria-label="Filter preview rows"
          className="flex items-center gap-1 rounded-4xl border border-border bg-card p-0.5"
        >
          <Button
            type="button"
            size="xs"
            aria-pressed={previewFilter === "all"}
            variant={previewFilter === "all" ? "secondary" : "ghost"}
            onClick={() => onFilterChange("all")}
          >
            All ({totalRowsCount})
          </Button>
          <Button
            type="button"
            size="xs"
            aria-pressed={previewFilter === "attention"}
            variant={previewFilter === "attention" ? "secondary" : "ghost"}
            onClick={() => onFilterChange("attention")}
          >
            Needs attention ({attentionCount})
          </Button>
        </div>
      )}
    </div>
  )
}

function CurrencyMismatchAlert({
  mismatchedCurrencies,
  selectedAccount,
  confirmed,
  disabled,
  onConfirmChange,
}: {
  mismatchedCurrencies: string[]
  selectedAccount?: ImportAccount
  confirmed: boolean
  disabled: boolean
  onConfirmChange: (checked: boolean) => void
}) {
  if (mismatchedCurrencies.length === 0 || !selectedAccount) return null

  return (
    <Alert variant="destructive">
      <AlertTriangleIcon className="size-4" />
      <AlertTitle>Currency mismatch</AlertTitle>
      <AlertDescription className="space-y-2.5">
        <p>
          Selected rows are in {mismatchedCurrencies.join(", ")}, but{" "}
          <strong>{selectedAccount.name}</strong> uses{" "}
          {selectedAccount.currency}. Switch the target account above or confirm
          below before importing.
        </p>
        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
          <Checkbox
            checked={confirmed}
            disabled={disabled}
            onCheckedChange={(checked) => onConfirmChange(Boolean(checked))}
          />
          <span>
            Import anyway into {selectedAccount.name} (
            {selectedAccount.currency})
          </span>
        </label>
      </AlertDescription>
    </Alert>
  )
}

function SkippedInvalidRowsBanner({
  invalidRowsCount,
  selectedValidCount,
  disabled,
  onEditOutput,
}: {
  invalidRowsCount: number
  selectedValidCount: number
  disabled: boolean
  onEditOutput: () => void
}) {
  if (invalidRowsCount === 0) return null

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-warning-border bg-warning px-4 py-2.5 text-xs text-warning-foreground">
      <div className="flex items-center gap-2">
        <AlertTriangleIcon className="size-4 shrink-0" aria-hidden="true" />
        <span>
          {invalidRowsCount} invalid{" "}
          {pluralize(invalidRowsCount, "row", "rows")} will be skipped
          automatically. You can import the {selectedValidCount} valid{" "}
          {pluralize(selectedValidCount, "row", "rows")} now or go back to edit
          the output.
        </span>
      </div>
      <Button
        type="button"
        size="xs"
        variant="outline"
        disabled={disabled}
        onClick={onEditOutput}
      >
        Edit output
      </Button>
    </div>
  )
}

function formatSubmitLabel(
  importPending: boolean,
  selectedCount: number,
  accountName?: string
): string {
  if (importPending) return "Importing..."
  const noun = pluralize(selectedCount, "transaction", "transactions")
  const target = accountName ? ` to ${accountName}` : ""
  return `Import ${selectedCount} ${noun}${target}`
}

function PreviewAccountSelector({
  accountsCount,
  selectedAccount,
  accountSelectItems,
  effectiveAccountId,
  disabled,
  onSelectAccount,
}: {
  accountsCount: number
  selectedAccount?: ImportAccount
  accountSelectItems: Array<{ value: string; label: string }>
  effectiveAccountId: string
  disabled: boolean
  onSelectAccount: (accountId: string) => void
}) {
  if (accountsCount === 0) return null
  const badge = selectedAccount
    ? getAccountTypeBadge(selectedAccount.type)
    : null

  return (
    <div className="flex items-center gap-2">
      {badge && <Badge className={badge.className}>{badge.label}</Badge>}
      <Label htmlFor="preview-account" className="sr-only">
        Target account
      </Label>
      <AccountSelect
        id="preview-account"
        disabled={disabled}
        className="w-48"
        items={accountSelectItems}
        value={effectiveAccountId}
        onValueChange={onSelectAccount}
      />
    </div>
  )
}

function usePreviewRows(
  parsedResult: ParseManualImportResult,
  previewFilter: PreviewFilter,
  deselectedIndices: Set<number>
) {
  const validRows = useMemo(
    () => parsedResult.rows.filter((r) => r.valid),
    [parsedResult]
  )
  const invalidRowsCount = parsedResult.rows.length - validRows.length
  const selectedValidRows = useMemo(
    () => validRows.filter((r) => !deselectedIndices.has(r.index)),
    [validRows, deselectedIndices]
  )
  const attentionRows = useMemo(
    () => getAttentionRows(parsedResult.rows),
    [parsedResult]
  )
  const displayedRows = useMemo(
    () =>
      previewFilter === "attention" && attentionRows.length > 0
        ? attentionRows
        : parsedResult.rows,
    [previewFilter, attentionRows, parsedResult]
  )
  const visibleValidRows = useMemo(
    () => displayedRows.filter((r) => r.valid),
    [displayedRows]
  )
  const selectedVisibleValidCount = useMemo(
    () =>
      visibleValidRows.filter((r) => !deselectedIndices.has(r.index)).length,
    [visibleValidRows, deselectedIndices]
  )

  return {
    validRows,
    invalidRowsCount,
    selectedValidRows,
    attentionRows,
    displayedRows,
    visibleValidRows,
    allVisibleValidSelected:
      visibleValidRows.length > 0 &&
      selectedVisibleValidCount === visibleValidRows.length,
    someVisibleValidSelected: selectedVisibleValidCount > 0,
  }
}

function usePreviewStepStore() {
  return useManualImportStore(
    useShallow((s) => ({
      setStep: s.setStep,
      setSelectedAccountId: s.setSelectedAccountId,
      previewFilter: s.previewFilter,
      setPreviewFilter: s.setPreviewFilter,
      confirmCurrencyMismatch: s.confirmCurrencyMismatch,
      setConfirmCurrencyMismatch: s.setConfirmCurrencyMismatch,
      deselectedIndices: s.deselectedIndices,
      toggleRowSelection: s.toggleRowSelection,
      toggleAllVisibleValid: s.toggleAllVisibleValid,
    }))
  )
}

function isPreviewSubmitDisabled(params: {
  selectedValidCount: number
  hasAccount: boolean
  importPending: boolean
  mismatchedCount: number
  confirmCurrencyMismatch: boolean
}): boolean {
  const hasUnconfirmedMismatch =
    params.mismatchedCount > 0 && !params.confirmCurrencyMismatch
  return (
    params.selectedValidCount === 0 ||
    !params.hasAccount ||
    params.importPending ||
    hasUnconfirmedMismatch
  )
}

function formatInvalidSummary(invalidRowsCount: number): string {
  return invalidRowsCount > 0
    ? ` · ${invalidRowsCount} invalid ${pluralize(invalidRowsCount, "row", "rows")} excluded`
    : ""
}

export function ImportPreviewStep({
  parsedResult,
  accounts,
  accountSelectItems,
  effectiveAccountId,
  selectedAccount,
  defaultCurrency,
  importPending,
  importIsError,
  importError,
  onSubmitImport,
}: {
  parsedResult: ParseManualImportResult
  accounts: ReadonlyArray<ImportAccount>
  accountSelectItems: Array<{ value: string; label: string }>
  effectiveAccountId: string
  selectedAccount?: ImportAccount
  defaultCurrency: string
  importPending: boolean
  importIsError: boolean
  importError: unknown
  onSubmitImport: (selectedValidRows: ParsedManualImportRow[]) => void
}) {
  const store = usePreviewStepStore()
  const rows = usePreviewRows(
    parsedResult,
    store.previewFilter,
    store.deselectedIndices
  )

  const summaryStats = useMemo(
    () =>
      computePreviewSummaryStats(
        rows.selectedValidRows,
        selectedAccount?.currency || defaultCurrency || "USD"
      ),
    [rows.selectedValidRows, selectedAccount, defaultCurrency]
  )

  const accountCurrency = selectedAccount?.currency
  const mismatchedCurrencies = useMemo(
    () => getMismatchedCurrencies(rows.selectedValidRows, accountCurrency),
    [rows.selectedValidRows, accountCurrency]
  )

  const submitDisabled = isPreviewSubmitDisabled({
    selectedValidCount: rows.selectedValidRows.length,
    hasAccount: Boolean(selectedAccount),
    importPending,
    mismatchedCount: mismatchedCurrencies.length,
    confirmCurrencyMismatch: store.confirmCurrencyMismatch,
  })

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <ListChecksIcon className="size-4 text-muted-foreground" />
            Preview &amp; select rows to import
          </CardTitle>
          <CardDescription>
            {rows.selectedValidRows.length} of {rows.validRows.length} valid{" "}
            {pluralize(rows.validRows.length, "row", "rows")} selected
            {formatInvalidSummary(rows.invalidRowsCount)}. Unmatched categories
            default to Other and unmatched tags are dropped.
          </CardDescription>
        </div>
        <PreviewAccountSelector
          accountsCount={accounts.length}
          selectedAccount={selectedAccount}
          accountSelectItems={accountSelectItems}
          effectiveAccountId={effectiveAccountId}
          disabled={importPending}
          onSelectAccount={store.setSelectedAccountId}
        />
      </CardHeader>
      <CardContent className="space-y-4">
        <PreviewSummaryBar
          summaryStats={summaryStats}
          totalRowsCount={parsedResult.rows.length}
          attentionCount={rows.attentionRows.length}
          previewFilter={store.previewFilter}
          onFilterChange={store.setPreviewFilter}
        />

        <CurrencyMismatchAlert
          mismatchedCurrencies={mismatchedCurrencies}
          selectedAccount={selectedAccount}
          confirmed={store.confirmCurrencyMismatch}
          disabled={importPending}
          onConfirmChange={store.setConfirmCurrencyMismatch}
        />

        <SkippedInvalidRowsBanner
          invalidRowsCount={rows.invalidRowsCount}
          selectedValidCount={rows.selectedValidRows.length}
          disabled={importPending}
          onEditOutput={() => store.setStep(2)}
        />

        {importIsError && (
          <Alert variant="destructive">
            <AlertCircleIcon className="size-4" />
            <AlertTitle>Import failed</AlertTitle>
            <AlertDescription>
              {getErrorMessage(importError, "Failed to import transactions.")}
            </AlertDescription>
          </Alert>
        )}

        <ImportPreviewTable
          allVisibleValidSelected={rows.allVisibleValidSelected}
          someVisibleValidSelected={rows.someVisibleValidSelected}
          importPending={importPending}
          visibleValidCount={rows.visibleValidRows.length}
          toggleAllVisibleValid={(checked) =>
            store.toggleAllVisibleValid(
              rows.visibleValidRows.map((row) => row.index),
              checked
            )
          }
          rows={rows.displayedRows}
          deselectedIndices={store.deselectedIndices}
          toggleRowSelection={store.toggleRowSelection}
        />
      </CardContent>
      <CardFooter className="flex items-center justify-between border-t pt-4">
        <Button
          type="button"
          variant="outline"
          disabled={importPending}
          onClick={() => store.setStep(2)}
        >
          <ArrowLeftIcon className="mr-1.5 size-4" />
          Back
        </Button>
        <Button
          type="button"
          disabled={submitDisabled}
          onClick={() => onSubmitImport(rows.selectedValidRows)}
        >
          {formatSubmitLabel(
            importPending,
            rows.selectedValidRows.length,
            selectedAccount?.name
          )}
        </Button>
      </CardFooter>
    </Card>
  )
}
