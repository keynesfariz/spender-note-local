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
  accounts: ReadonlyArray<{
    id: string
    name: string
    type: string
    currency: string
  }>
  accountSelectItems: Array<{ value: string; label: string }>
  effectiveAccountId: string
  selectedAccount?: {
    id: string
    name: string
    type: string
    currency: string
  }
  defaultCurrency: string
  importPending: boolean
  importIsError: boolean
  importError: unknown
  onSubmitImport: (selectedValidRows: ParsedManualImportRow[]) => void
}) {
  const {
    setStep,
    setSelectedAccountId,
    previewFilter,
    setPreviewFilter,
    confirmCurrencyMismatch,
    setConfirmCurrencyMismatch,
    deselectedIndices,
    toggleRowSelection,
    toggleAllVisibleValid: toggleAllVisibleValidInStore,
  } = useManualImportStore(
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

  const summaryStats = useMemo(
    () =>
      computePreviewSummaryStats(
        selectedValidRows,
        selectedAccount?.currency || defaultCurrency || "USD"
      ),
    [selectedValidRows, selectedAccount, defaultCurrency]
  )

  const mismatchedCurrencies = useMemo(
    () => getMismatchedCurrencies(selectedValidRows, selectedAccount?.currency),
    [selectedValidRows, selectedAccount]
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

  function toggleAllVisibleValid(checked: boolean) {
    toggleAllVisibleValidInStore(
      visibleValidRows.map((row) => row.index),
      checked
    )
  }

  const allVisibleValidSelected =
    visibleValidRows.length > 0 &&
    selectedVisibleValidCount === visibleValidRows.length
  const someVisibleValidSelected = selectedVisibleValidCount > 0

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <ListChecksIcon className="size-4 text-muted-foreground" />
            Preview &amp; select rows to import
          </CardTitle>
          <CardDescription>
            {selectedValidRows.length} of {validRows.length} valid{" "}
            {validRows.length === 1 ? "row" : "rows"} selected
            {invalidRowsCount > 0
              ? ` · ${invalidRowsCount} invalid ${invalidRowsCount === 1 ? "row" : "rows"} excluded`
              : ""}
            . Unmatched categories default to Other and unmatched tags are
            dropped.
          </CardDescription>
        </div>
        {accounts.length > 0 && (
          <div className="flex items-center gap-2">
            {selectedAccount && (
              <Badge
                className={
                  selectedAccount.type === "credit_card"
                    ? "bg-credit text-credit-foreground"
                    : "bg-wallet text-wallet-foreground"
                }
              >
                {selectedAccount.type === "credit_card" ? "Credit" : "Wallet"}
              </Badge>
            )}
            <Label htmlFor="preview-account" className="sr-only">
              Target account
            </Label>
            <AccountSelect
              id="preview-account"
              disabled={importPending}
              className="w-48"
              items={accountSelectItems}
              value={effectiveAccountId}
              onValueChange={setSelectedAccountId}
            />
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-summary px-4 py-3">
          <dl className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <div>
              <dt className="text-muted-foreground">Expenses</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                {summaryStats.totals
                  .map((t) => formatMinorCurrency(t.expensesMinor, t.currency))
                  .join(" · ")}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Income</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                {summaryStats.totals
                  .map((t) => formatMinorCurrency(t.incomeMinor, t.currency))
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

          {attentionRows.length > 0 && (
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
                onClick={() => setPreviewFilter("all")}
              >
                All ({parsedResult.rows.length})
              </Button>
              <Button
                type="button"
                size="xs"
                aria-pressed={previewFilter === "attention"}
                variant={previewFilter === "attention" ? "secondary" : "ghost"}
                onClick={() => setPreviewFilter("attention")}
              >
                Needs attention ({attentionRows.length})
              </Button>
            </div>
          )}
        </div>

        {mismatchedCurrencies.length > 0 && selectedAccount && (
          <Alert variant="destructive">
            <AlertTriangleIcon className="size-4" />
            <AlertTitle>Currency mismatch</AlertTitle>
            <AlertDescription className="space-y-2.5">
              <p>
                Selected rows are in {mismatchedCurrencies.join(", ")}, but{" "}
                <strong>{selectedAccount.name}</strong> uses{" "}
                {selectedAccount.currency}. Switch the target account above or
                confirm below before importing.
              </p>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                <Checkbox
                  checked={confirmCurrencyMismatch}
                  disabled={importPending}
                  onCheckedChange={(checked) =>
                    setConfirmCurrencyMismatch(Boolean(checked))
                  }
                />
                <span>
                  Import anyway into {selectedAccount.name} (
                  {selectedAccount.currency})
                </span>
              </label>
            </AlertDescription>
          </Alert>
        )}

        {invalidRowsCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-warning-border bg-warning px-4 py-2.5 text-xs text-warning-foreground">
            <div className="flex items-center gap-2">
              <AlertTriangleIcon
                className="size-4 shrink-0"
                aria-hidden="true"
              />
              <span>
                {invalidRowsCount} invalid{" "}
                {invalidRowsCount === 1 ? "row" : "rows"} will be skipped
                automatically. You can import the {selectedValidRows.length}{" "}
                valid {selectedValidRows.length === 1 ? "row" : "rows"} now or
                go back to edit the output.
              </span>
            </div>
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={importPending}
              onClick={() => setStep(2)}
            >
              Edit output
            </Button>
          </div>
        )}

        {importIsError && (
          <Alert variant="destructive">
            <AlertCircleIcon className="size-4" />
            <AlertTitle>Import failed</AlertTitle>
            <AlertDescription>
              {importError instanceof Error
                ? importError.message
                : "Failed to import transactions."}
            </AlertDescription>
          </Alert>
        )}

        <ImportPreviewTable
          allVisibleValidSelected={allVisibleValidSelected}
          someVisibleValidSelected={someVisibleValidSelected}
          importPending={importPending}
          visibleValidCount={visibleValidRows.length}
          toggleAllVisibleValid={toggleAllVisibleValid}
          rows={displayedRows}
          deselectedIndices={deselectedIndices}
          toggleRowSelection={toggleRowSelection}
        />
      </CardContent>
      <CardFooter className="flex items-center justify-between border-t pt-4">
        <Button
          type="button"
          variant="outline"
          disabled={importPending}
          onClick={() => setStep(2)}
        >
          <ArrowLeftIcon className="mr-1.5 size-4" />
          Back
        </Button>
        <Button
          type="button"
          disabled={
            selectedValidRows.length === 0 ||
            !selectedAccount ||
            importPending ||
            (mismatchedCurrencies.length > 0 && !confirmCurrencyMismatch)
          }
          onClick={() => onSubmitImport(selectedValidRows)}
        >
          {importPending
            ? "Importing..."
            : `Import ${selectedValidRows.length} ${selectedValidRows.length === 1 ? "transaction" : "transactions"}${selectedAccount ? ` to ${selectedAccount.name}` : ""}`}
        </Button>
      </CardFooter>
    </Card>
  )
}
