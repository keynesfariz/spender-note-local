"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckIcon } from "lucide-react"
import { useEffect, useMemo, useRef } from "react"
import { useShallow } from "zustand/react/shallow"

import { LocaleSetupAlert } from "@/components/locale/locale-setup-alert"
import { PageLayout } from "@/components/PageLayout"
import { accountOptionsQuery } from "@/lib/api/accounts"
import { categoriesQuery } from "@/lib/api/categories"
import { localeQuery } from "@/lib/api/settings"
import { tagsQuery } from "@/lib/api/tags"
import {
  importManualTransactionsApi,
  invalidateTransactionRelatedQueries,
} from "@/lib/api/transactions"
import type { ParsedManualImportRow } from "@/lib/manual-import"
import {
  useManualImportStore,
  type ManualImportWizardStep,
} from "@/stores/manual-import-store"
import { ImportJsonInput } from "./import-json-input"
import { ImportPreviewStep } from "./import-preview-step"
import { ImportPromptStep } from "./import-prompt-step"
import { ImportReceiptCard } from "./import-receipt-card"

const WIZARD_STEPS: ReadonlyArray<{
  step: ManualImportWizardStep
  label: string
}> = [
  { step: 1, label: "Prepare prompt" },
  { step: 2, label: "Upload or paste" },
  { step: 3, label: "Preview & import" },
]

export function ManualImportView() {
  const queryClient = useQueryClient()
  const localeDataQuery = useQuery(localeQuery())
  const accountsDataQuery = useQuery(accountOptionsQuery())
  const categoriesDataQuery = useQuery(categoriesQuery())
  const tagsDataQuery = useQuery(tagsQuery())

  const timezone = localeDataQuery.data?.timezone ?? ""
  const currency = localeDataQuery.data?.currency ?? ""
  const isConfigured = Boolean(timezone && currency)

  const accounts = useMemo(
    () => accountsDataQuery.data ?? [],
    [accountsDataQuery.data]
  )
  const categoryNames = useMemo(
    () => (categoriesDataQuery.data ?? []).map((c) => c.name),
    [categoriesDataQuery.data]
  )
  const tagNames = useMemo(
    () => (tagsDataQuery.data ?? []).map((t) => t.name),
    [tagsDataQuery.data]
  )

  const {
    requestedStep,
    setStep,
    selectedAccountId,
    rawJson,
    isReadingFile,
    validation,
    validateAndPreview,
    bumpInputRevision,
    onImportSuccess,
    startOver,
  } = useManualImportStore(
    useShallow((s) => ({
      requestedStep: s.requestedStep,
      setStep: s.setStep,
      selectedAccountId: s.selectedAccountId,
      rawJson: s.rawJson,
      isReadingFile: s.isReadingFile,
      validation: s.validation,
      validateAndPreview: s.validateAndPreview,
      bumpInputRevision: s.bumpInputRevision,
      onImportSuccess: s.onImportSuccess,
      startOver: s.startOver,
    }))
  )

  const effectiveAccountId =
    selectedAccountId || (accounts.length > 0 ? accounts[0].id : "")
  const selectedAccount = accounts.find((a) => a.id === effectiveAccountId)

  const accountSelectItems = useMemo(
    () =>
      accounts.map((a) => ({
        value: a.id,
        label: `${a.name} (${a.currency})`,
      })),
    [accounts]
  )

  const parseOptions = useMemo(
    () => ({
      defaultCurrency: currency,
      timezone,
      categories: categoryNames,
      tags: tagNames,
    }),
    [currency, timezone, categoryNames, tagNames]
  )

  const validationContext = isConfigured ? parseOptions : null
  const submitting = useRef(false)
  const currentResult =
    validation?.context === validationContext ? validation.result : null
  const canPreview = Boolean(
    !isReadingFile &&
    currentResult &&
    !currentResult.error &&
    currentResult.rows.length > 0
  )
  const canValidate = Boolean(
    !isReadingFile && validationContext && rawJson.trim()
  )

  const importMutation = useMutation({
    mutationFn: ({
      request,
    }: {
      request: Parameters<typeof importManualTransactionsApi>[0]
      accountName: string
      accountType: string
    }) => importManualTransactionsApi(request),
    onSuccess: () => {
      onImportSuccess()
      invalidateTransactionRelatedQueries(queryClient)
    },
    onSettled: () => {
      submitting.current = false
    },
  })

  const parsedResult = importMutation.isPending
    ? validation?.result
    : currentResult

  const receipt = importMutation.data
  const importedCount = receipt?.importedCount ?? null
  const importedAccountName = receipt
    ? importMutation.variables?.accountName
    : undefined
  const importedAccountType = receipt
    ? importMutation.variables?.accountType
    : undefined
  const step =
    requestedStep === 3 && !canPreview && !receipt && !importMutation.isPending
      ? 2
      : requestedStep

  const hasUnsavedRawJson = rawJson.trim().length > 0 && importedCount === null

  useEffect(() => {
    if (!hasUnsavedRawJson) return
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener("beforeunload", handleBeforeUnload)
    return () => window.removeEventListener("beforeunload", handleBeforeUnload)
  }, [hasUnsavedRawJson])

  function openPreview() {
    if (receipt || canPreview) {
      setStep(3)
    } else if (!currentResult) {
      validateAndPreview(rawJson, validationContext)
    }
  }

  function submitImport(selectedValidRows: ParsedManualImportRow[]) {
    if (submitting.current || !canPreview || !selectedAccount) return
    const transactions = selectedValidRows.flatMap((row) =>
      row.payload ? [row.payload] : []
    )
    if (transactions.length === 0) return
    submitting.current = true
    bumpInputRevision()
    importMutation.mutate({
      request: { account_id: selectedAccount.id, transactions },
      accountName: selectedAccount.name,
      accountType: selectedAccount.type,
    })
  }

  function handleStartOver() {
    startOver()
    importMutation.reset()
  }

  const canAdvanceStep1 = Boolean(isConfigured && selectedAccount)

  return (
    <PageLayout
      title="Manual Import"
      subtitle="Import bank statement PDFs by generating a tailored extraction prompt and reviewing the parsed transactions before saving."
    >
      {!localeDataQuery.isLoading && !isConfigured && (
        <LocaleSetupAlert showTitle>
          Configure your currency and timezone in Settings before generating an
          import prompt.
        </LocaleSetupAlert>
      )}

      <nav aria-label="Import steps" className="grid gap-2 sm:grid-cols-3">
        {WIZARD_STEPS.map(({ step: s, label }) => {
          const isActive = step === s
          const isCompleted =
            (s === 1 && step > 1) ||
            (s === 2 && (step > 2 || canPreview)) ||
            (s === 3 && importedCount !== null)
          const isDisabled =
            importMutation.isPending ||
            (s === 2 && !canAdvanceStep1) ||
            (s === 3 && !canValidate && importedCount === null)

          return (
            <button
              key={s}
              type="button"
              disabled={isDisabled}
              aria-current={isActive ? "step" : undefined}
              onClick={() => (s === 3 ? openPreview() : setStep(s))}
              className={`flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left text-sm transition-colors ${
                isActive
                  ? "border-primary bg-primary/8 font-medium text-foreground"
                  : isDisabled
                    ? "cursor-not-allowed border-border/60 bg-muted/30 text-muted-foreground opacity-60"
                    : "border-border bg-card text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              }`}
            >
              <span
                className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                  isActive || isCompleted
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {isCompleted && !isActive ? (
                  <>
                    <CheckIcon className="size-3.5" aria-hidden="true" />
                    <span className="sr-only">Completed</span>
                  </>
                ) : (
                  s
                )}
              </span>
              <span className="truncate">{label}</span>
            </button>
          )
        })}
      </nav>

      {step === 1 && (
        <ImportPromptStep
          accounts={accounts}
          accountsLoading={accountsDataQuery.isLoading}
          accountSelectItems={accountSelectItems}
          effectiveAccountId={effectiveAccountId}
          selectedAccount={selectedAccount}
          isConfigured={isConfigured}
          currency={currency}
          timezone={timezone}
          categoryNames={categoryNames}
          tagNames={tagNames}
          canAdvanceStep1={canAdvanceStep1}
        />
      )}

      {step === 2 && (
        <ImportJsonInput
          selectedAccount={selectedAccount}
          validationContext={validationContext}
          hasReceipt={Boolean(receipt)}
          onResetImport={importMutation.reset}
        />
      )}

      {step === 3 && importedCount !== null && (
        <ImportReceiptCard
          importedCount={importedCount}
          accountName={importedAccountName}
          accountType={importedAccountType}
          onStartOver={handleStartOver}
        />
      )}

      {step === 3 && importedCount === null && parsedResult && (
        <ImportPreviewStep
          parsedResult={parsedResult}
          accounts={accounts}
          accountSelectItems={accountSelectItems}
          effectiveAccountId={effectiveAccountId}
          selectedAccount={selectedAccount}
          defaultCurrency={currency}
          importPending={importMutation.isPending}
          importIsError={importMutation.isError}
          importError={importMutation.error}
          onSubmitImport={submitImport}
        />
      )}
    </PageLayout>
  )
}
