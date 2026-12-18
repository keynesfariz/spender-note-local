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
import type { AppLocaleView } from "@/lib/api/types.generated"
import { DEFAULT_NUMBER_FORMAT } from "@/lib/number-format"
import type {
  ParsedManualImportRow,
  ParseManualImportResult,
} from "@/lib/manual-import"
import {
  useManualImportStore,
  type ManualImportParseContext,
  type ManualImportWizardStep,
} from "@/stores/manual-import-store"
import { ImportJsonInput } from "./import-json-input"
import { ImportPreviewStep } from "./import-preview-step"
import { ImportPromptStep } from "./import-prompt-step"
import { ImportReceiptCard } from "./import-receipt-card"
import {
  deriveValidationState,
  openOrValidatePreview,
} from "./import-validation-helpers"

const WIZARD_STEPS: ReadonlyArray<{
  step: ManualImportWizardStep
  label: string
}> = [
  { step: 1, label: "Prepare prompt" },
  { step: 2, label: "Upload or paste" },
  { step: 3, label: "Preview & import" },
]

interface StepStatusFlags {
  currentStep: ManualImportWizardStep
  canAdvanceStep1: boolean
  canPreview: boolean
  canValidate: boolean
  hasReceipt: boolean
  isPending: boolean
}

function getStepButtonClass(isActive: boolean, isDisabled: boolean): string {
  if (isActive) {
    return "border-primary bg-primary/8 font-medium text-foreground"
  }
  if (isDisabled) {
    return "cursor-not-allowed border-border/60 bg-muted/30 text-muted-foreground opacity-60"
  }
  return "border-border bg-card text-muted-foreground hover:bg-muted/50 hover:text-foreground"
}

function isStepCompleted(
  step: ManualImportWizardStep,
  flags: StepStatusFlags
): boolean {
  if (step === 1) return flags.currentStep > 1
  if (step === 2) return flags.currentStep > 2 || flags.canPreview
  return flags.hasReceipt
}

function isStepDisabled(
  step: ManualImportWizardStep,
  flags: StepStatusFlags
): boolean {
  if (flags.isPending) return true
  if (step === 2) return !flags.canAdvanceStep1
  if (step === 3) return !flags.canValidate && !flags.hasReceipt
  return false
}

function ImportWizardStepper({
  flags,
  onSelectStep,
  onOpenPreview,
}: {
  flags: StepStatusFlags
  onSelectStep: (step: ManualImportWizardStep) => void
  onOpenPreview: () => void
}) {
  return (
    <nav aria-label="Import steps" className="grid gap-2 sm:grid-cols-3">
      {WIZARD_STEPS.map(({ step: s, label }) => {
        const isActive = flags.currentStep === s
        const isCompleted = isStepCompleted(s, flags)
        const isDisabled = isStepDisabled(s, flags)
        const showCheck = isCompleted && !isActive

        return (
          <button
            key={s}
            type="button"
            disabled={isDisabled}
            aria-current={isActive ? "step" : undefined}
            onClick={() => (s === 3 ? onOpenPreview() : onSelectStep(s))}
            className={`flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left text-sm transition-colors ${getStepButtonClass(isActive, isDisabled)}`}
          >
            <span
              className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                isActive || isCompleted
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {showCheck ? (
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
  )
}

function useBeforeUnloadWarning(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener("beforeunload", handleBeforeUnload)
    return () => window.removeEventListener("beforeunload", handleBeforeUnload)
  }, [enabled])
}

function resolveLocale(data?: AppLocaleView) {
  const timezone = data?.timezone ?? ""
  const currency = data?.currency ?? ""
  return { timezone, currency, isConfigured: Boolean(timezone && currency) }
}

function resolveSeparators(data?: AppLocaleView) {
  if (!data) return DEFAULT_NUMBER_FORMAT
  return {
    thousandSeparator: data.thousand_separator,
    decimalSeparator: data.decimal_separator,
  }
}

function useManualImportContext(selectedAccountId: string) {
  const localeDataQuery = useQuery(localeQuery())
  const accountsDataQuery = useQuery(accountOptionsQuery())
  const categoriesDataQuery = useQuery(categoriesQuery())
  const tagsDataQuery = useQuery(tagsQuery())

  const { timezone, currency, isConfigured } = resolveLocale(
    localeDataQuery.data
  )
  const { thousandSeparator, decimalSeparator } = resolveSeparators(
    localeDataQuery.data
  )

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
      numberFormat: { thousandSeparator, decimalSeparator },
    }),
    [currency, timezone, categoryNames, tagNames, thousandSeparator, decimalSeparator]
  )

  const effectiveAccountId = selectedAccountId || accounts[0]?.id || ""
  const selectedAccount = accounts.find((a) => a.id === effectiveAccountId)

  return {
    localeLoading: localeDataQuery.isLoading,
    accountsLoading: accountsDataQuery.isLoading,
    timezone,
    currency,
    isConfigured,
    accounts,
    categoryNames,
    tagNames,
    accountSelectItems,
    effectiveAccountId,
    selectedAccount,
    validationContext: isConfigured ? parseOptions : null,
  }
}

function useManualImportSubmission(params: {
  canPreview: boolean
  selectedAccount?: { id: string; name: string; type: string }
  bumpInputRevision: () => void
  onImportSuccess: () => void
}) {
  const { canPreview, selectedAccount, bumpInputRevision, onImportSuccess } =
    params
  const queryClient = useQueryClient()
  const submitting = useRef(false)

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

  return {
    importMutation,
    submitImport,
    importedCount: importMutation.data?.importedCount ?? null,
    importedAccountName: importMutation.variables?.accountName,
    importedAccountType: importMutation.variables?.accountType,
  }
}

function ManualImportStepContent(props: {
  step: ManualImportWizardStep
  ctx: ReturnType<typeof useManualImportContext> & {
    validationContext: ManualImportParseContext | null
  }
  canAdvanceStep1: boolean
  hasReceipt: boolean
  importedCount: number | null
  importedAccountName?: string
  importedAccountType?: string
  parsedResult: ParseManualImportResult | null | undefined
  importPending: boolean
  importIsError: boolean
  importError: unknown
  onResetImport: () => void
  onStartOver: () => void
  onSubmitImport: (selectedValidRows: ParsedManualImportRow[]) => void
}) {
  const { ctx } = props
  if (props.step === 1) {
    return (
      <ImportPromptStep
        accounts={ctx.accounts}
        accountsLoading={ctx.accountsLoading}
        accountSelectItems={ctx.accountSelectItems}
        effectiveAccountId={ctx.effectiveAccountId}
        selectedAccount={ctx.selectedAccount}
        isConfigured={ctx.isConfigured}
        currency={ctx.currency}
        timezone={ctx.timezone}
        categoryNames={ctx.categoryNames}
        tagNames={ctx.tagNames}
        canAdvanceStep1={props.canAdvanceStep1}
      />
    )
  }

  if (props.step === 2) {
    return (
      <ImportJsonInput
        selectedAccount={ctx.selectedAccount}
        validationContext={ctx.validationContext}
        hasReceipt={props.hasReceipt}
        onResetImport={props.onResetImport}
      />
    )
  }

  if (props.importedCount !== null) {
    return (
      <ImportReceiptCard
        importedCount={props.importedCount}
        accountName={props.importedAccountName}
        accountType={props.importedAccountType}
        onStartOver={props.onStartOver}
      />
    )
  }

  if (!props.parsedResult) return null

  return (
    <ImportPreviewStep
      parsedResult={props.parsedResult}
      accounts={ctx.accounts}
      accountSelectItems={ctx.accountSelectItems}
      effectiveAccountId={ctx.effectiveAccountId}
      selectedAccount={ctx.selectedAccount}
      defaultCurrency={ctx.currency}
      importPending={props.importPending}
      importIsError={props.importIsError}
      importError={props.importError}
      onSubmitImport={props.onSubmitImport}
    />
  )
}

function resolvePreviewState(params: {
  requestedStep: ManualImportWizardStep
  canPreview: boolean
  isPending: boolean
  importedCount: number | null
  validationResult: ParseManualImportResult | undefined
  currentResult: ParseManualImportResult | null
}) {
  const hasReceipt = params.importedCount !== null
  const canStayOnPreview = params.canPreview || hasReceipt || params.isPending
  const step: ManualImportWizardStep =
    params.requestedStep === 3 && !canStayOnPreview ? 2 : params.requestedStep
  const parsedResult = params.isPending
    ? params.validationResult
    : params.currentResult
  return { hasReceipt, step, parsedResult }
}

export function ManualImportView() {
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

  const ctx = useManualImportContext(selectedAccountId)
  const { currentResult, canPreview, canValidate } = deriveValidationState({
    validation,
    validationContext: ctx.validationContext,
    isReadingFile,
    rawJson,
  })
  const {
    importMutation,
    submitImport,
    importedCount,
    importedAccountName,
    importedAccountType,
  } = useManualImportSubmission({
    canPreview,
    selectedAccount: ctx.selectedAccount,
    bumpInputRevision,
    onImportSuccess,
  })

  const { hasReceipt, step, parsedResult } = resolvePreviewState({
    requestedStep,
    canPreview,
    isPending: importMutation.isPending,
    importedCount,
    validationResult: validation?.result,
    currentResult,
  })

  useBeforeUnloadWarning(Boolean(rawJson.trim()) && !hasReceipt)

  function openPreview() {
    openOrValidatePreview({
      hasReceipt,
      canPreview,
      currentResult,
      rawJson,
      validationContext: ctx.validationContext,
      setStep,
      validateAndPreview,
    })
  }

  function handleStartOver() {
    startOver()
    importMutation.reset()
  }

  const canAdvanceStep1 = Boolean(ctx.isConfigured && ctx.selectedAccount)
  const showLocaleAlert = !ctx.localeLoading && !ctx.isConfigured

  return (
    <PageLayout
      title="Manual Import"
      subtitle="Import bank statement PDFs by generating a tailored extraction prompt and reviewing the parsed transactions before saving."
    >
      {showLocaleAlert && (
        <LocaleSetupAlert showTitle>
          Configure your currency and timezone in Settings before generating an
          import prompt.
        </LocaleSetupAlert>
      )}

      <ImportWizardStepper
        flags={{
          currentStep: step,
          canAdvanceStep1,
          canPreview,
          canValidate,
          hasReceipt,
          isPending: importMutation.isPending,
        }}
        onSelectStep={setStep}
        onOpenPreview={openPreview}
      />

      <ManualImportStepContent
        step={step}
        ctx={ctx}
        canAdvanceStep1={canAdvanceStep1}
        hasReceipt={hasReceipt}
        importedCount={importedCount}
        importedAccountName={importedAccountName}
        importedAccountType={importedAccountType}
        parsedResult={parsedResult}
        importPending={importMutation.isPending}
        importIsError={importMutation.isError}
        importError={importMutation.error}
        onResetImport={importMutation.reset}
        onStartOver={handleStartOver}
        onSubmitImport={submitImport}
      />
    </PageLayout>
  )
}
