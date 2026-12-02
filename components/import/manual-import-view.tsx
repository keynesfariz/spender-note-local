"use client"

import { ImportPreviewTable } from "./import-preview-table"
import { ImportJsonInput } from "./import-json-input"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  AlertCircleIcon,
  AlertTriangleIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircle2Icon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CopyIcon,
  ListChecksIcon,
  RotateCcwIcon,
  ShieldAlertIcon,
  SparklesIcon,
} from "lucide-react"
import Link from "next/link"
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react"

import { LocaleSetupAlert } from "@/components/locale/locale-setup-alert"
import { PageLayout } from "@/components/PageLayout"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Skeleton } from "@/components/ui/skeleton"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { accountOptionsQuery } from "@/lib/api/accounts"
import { categoriesQuery } from "@/lib/api/categories"
import { localeQuery } from "@/lib/api/settings"
import { tagsQuery } from "@/lib/api/tags"
import {
  importManualTransactionsApi,
  invalidateTransactionRelatedQueries,
} from "@/lib/api/transactions"
import { formatMinorCurrency } from "@/lib/format"
import { AccountSelect } from "./import-account-select"
import {
  buildManualImportPrompt,
  parseManualImportJson,
  type ParseManualImportResult,
} from "@/lib/manual-import"

type WizardStep = 1 | 2 | 3

const WIZARD_STEPS: ReadonlyArray<{ step: WizardStep; label: string }> = [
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

  const [requestedStep, setStep] = useState<WizardStep>(1)
  const [selectedAccountId, setSelectedAccountId] = useState<string>("")
  const [customInstructions, setCustomInstructions] = useState("")
  const [copied, setCopied] = useState(false)
  const [hasCopiedPrompt, setHasCopiedPrompt] = useState(false)
  const [copyError, setCopyError] = useState("")
  const [promptExpanded, setPromptExpanded] = useState(false)
  const [rawJson, setRawJson] = useState("")
  const [uploadedFileName, setUploadedFileName] = useState("")
  const [previewFilter, setPreviewFilter] = useState<"all" | "attention">("all")
  const [confirmCurrencyMismatch, setConfirmCurrencyMismatch] = useState(false)
  const [deselectedIndices, setDeselectedIndices] = useState<Set<number>>(
    () => new Set()
  )
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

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

  const generatedPrompt = useMemo(() => {
    if (!isConfigured || !selectedAccount) return ""
    return buildManualImportPrompt({
      accountName: selectedAccount.name,
      accountType: selectedAccount.type,
      currency,
      timezone,
      categories: categoryNames,
      tags: tagNames,
      customInstructions,
    })
  }, [
    isConfigured,
    selectedAccount,
    currency,
    timezone,
    categoryNames,
    tagNames,
    customInstructions,
  ])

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
  const currentContext = useRef(validationContext)
  useLayoutEffect(() => {
    currentContext.current = validationContext
  }, [validationContext])

  const [validation, setValidation] = useState<{
    context: typeof parseOptions
    result: ParseManualImportResult
  } | null>(null)
  const [isReadingFile, setIsReadingFile] = useState(false)
  const [fileError, setFileError] = useState("")
  const inputRevision = useRef(0)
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
      setRawJson("")
      setUploadedFileName("")
      setValidation(null)
      setPreviewFilter("all")
      setDeselectedIndices(new Set())
      invalidateTransactionRelatedQueries(queryClient)
    },
    onSettled: () => {
      submitting.current = false
    },
  })

  const parsedResult = importMutation.isPending
    ? validation?.result
    : currentResult
  const validRows = useMemo(
    () => (parsedResult?.rows ?? []).filter((r) => r.valid),
    [parsedResult]
  )
  const invalidRows = useMemo(
    () => (parsedResult?.rows ?? []).filter((r) => !r.valid),
    [parsedResult]
  )
  const invalidRowsCount = invalidRows.length
  const selectedValidRows = useMemo(
    () => validRows.filter((r) => !deselectedIndices.has(r.index)),
    [validRows, deselectedIndices]
  )

  const attentionRows = useMemo(
    () =>
      (parsedResult?.rows ?? []).filter(
        (r) =>
          !r.valid ||
          (!r.categoryMatched && Boolean(r.rawCategory)) ||
          r.droppedTags.length > 0
      ),
    [parsedResult]
  )

  const displayedRows = useMemo(
    () =>
      previewFilter === "attention" && attentionRows.length > 0
        ? attentionRows
        : (parsedResult?.rows ?? []),
    [previewFilter, attentionRows, parsedResult]
  )

  const summaryStats = useMemo(() => {
    const byCurrency = new Map<
      string,
      { expensesMinor: number; incomeMinor: number }
    >()
    let minDate = ""
    let maxDate = ""
    const fallbackCurrency = selectedAccount?.currency || currency || "USD"

    for (const row of selectedValidRows) {
      const rowCurrency = row.currency || fallbackCurrency
      const bucket = byCurrency.get(rowCurrency) ?? {
        expensesMinor: 0,
        incomeMinor: 0,
      }
      if (row.kind === "income") {
        bucket.incomeMinor += row.amountMinor
      } else {
        bucket.expensesMinor += row.amountMinor
      }
      byCurrency.set(rowCurrency, bucket)

      if (row.dateDisplay) {
        if (!minDate || row.dateDisplay < minDate) minDate = row.dateDisplay
        if (!maxDate || row.dateDisplay > maxDate) maxDate = row.dateDisplay
      }
    }

    const totals =
      byCurrency.size > 0
        ? Array.from(byCurrency.entries()).map(([curr, values]) => ({
            currency: curr,
            ...values,
          }))
        : [{ currency: fallbackCurrency, expensesMinor: 0, incomeMinor: 0 }]

    return {
      totals,
      dateSpan:
        minDate && maxDate
          ? minDate === maxDate
            ? minDate
            : `${minDate} – ${maxDate}`
          : null,
    }
  }, [selectedValidRows, selectedAccount, currency])

  const mismatchedCurrencies = useMemo(() => {
    if (!selectedAccount?.currency) return []
    const mismatched = new Set<string>()
    for (const row of selectedValidRows) {
      if (row.currency && row.currency !== selectedAccount.currency) {
        mismatched.add(row.currency)
      }
    }
    return Array.from(mismatched)
  }, [selectedValidRows, selectedAccount])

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

  function updateRawJson(nextJson: string) {
    inputRevision.current += 1
    setIsReadingFile(false)
    setRawJson(nextJson)
    setFileError("")
    setValidation(null)
    setPreviewFilter("all")
    setConfirmCurrencyMismatch(false)
    setDeselectedIndices(new Set())
    importMutation.reset()
  }

  function preview(raw: string, context: typeof validationContext) {
    if (!context || !raw.trim()) return
    const result = parseManualImportJson(raw, context)
    setValidation({ context, result })
    setPreviewFilter("all")
    setDeselectedIndices(new Set())
    if (!result.error && result.rows.length > 0) setStep(3)
  }

  function openPreview() {
    if (receipt || canPreview) {
      setStep(3)
    } else if (!currentResult) {
      preview(rawJson, validationContext)
    }
  }

  function submitImport() {
    if (submitting.current || !canPreview || !selectedAccount) return
    const transactions = selectedValidRows.flatMap((row) =>
      row.payload ? [row.payload] : []
    )
    if (transactions.length === 0) return
    submitting.current = true
    inputRevision.current += 1
    importMutation.mutate({
      request: { account_id: selectedAccount.id, transactions },
      accountName: selectedAccount.name,
      accountType: selectedAccount.type,
    })
  }

  async function handleCopyPrompt() {
    if (!generatedPrompt) return
    setCopyError("")
    try {
      await navigator.clipboard.writeText(generatedPrompt)
      setCopied(true)
      setHasCopiedPrompt(true)
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false)
        copyTimerRef.current = null
      }, 2000)
    } catch {
      setCopyError(
        "Could not copy automatically. Click 'Show full prompt' below to copy manually."
      )
    }
  }

  async function readJsonFile(file: File) {
    const revision = ++inputRevision.current
    setUploadedFileName(file.name)
    setIsReadingFile(true)
    setFileError("")
    let content: string
    try {
      content = await file.text()
    } catch {
      if (revision === inputRevision.current) {
        setIsReadingFile(false)
        setFileError("Could not read the JSON file. Select it again to retry.")
      }
      return
    }
    if (revision !== inputRevision.current) return

    updateRawJson(content)
    if (!content.trim()) {
      setFileError("The JSON file is empty.")
      return
    }
    preview(content, currentContext.current)
  }

  async function handleFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    await readJsonFile(file)
  }

  function handleClearJson() {
    setUploadedFileName("")
    updateRawJson("")
  }

  function handleStartOver() {
    setUploadedFileName("")
    setCustomInstructions("")
    setHasCopiedPrompt(false)
    setConfirmCurrencyMismatch(false)
    updateRawJson("")
    setStep(1)
  }

  const toggleRowSelection = useCallback((index: number, checked: boolean) => {
    setDeselectedIndices((prev) => {
      const next = new Set(prev)
      if (checked) {
        next.delete(index)
      } else {
        next.add(index)
      }
      return next
    })
  }, [])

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
    setDeselectedIndices((prev) => {
      const next = new Set(prev)
      for (const row of visibleValidRows) {
        if (checked) {
          next.delete(row.index)
        } else {
          next.add(row.index)
        }
      }
      return next
    })
  }

  const allVisibleValidSelected =
    visibleValidRows.length > 0 &&
    selectedVisibleValidCount === visibleValidRows.length
  const someVisibleValidSelected = selectedVisibleValidCount > 0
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
        <Card className="gap-5 pt-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border/60 bg-summary px-6 py-3.5">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <SparklesIcon className="size-4 text-muted-foreground" />
              Prepare extraction prompt
            </CardTitle>
            <CardDescription className="text-xs">
              Configure your target account on the left; copy the live prompt on
              the right.
            </CardDescription>
          </div>
          <CardContent>
            <div className="grid gap-6 lg:grid-cols-3 lg:items-stretch">
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="import-account">Target account</Label>
                  {accountsDataQuery.isLoading ? (
                    <Skeleton
                      role="status"
                      aria-label="Loading accounts"
                      className="h-9 w-full rounded-lg"
                    />
                  ) : accounts.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No accounts found.{" "}
                      <Link
                        href="/accounts"
                        className="text-link underline underline-offset-4"
                      >
                        Create an account
                      </Link>{" "}
                      first.
                    </p>
                  ) : (
                    <AccountSelect
                      id="import-account"
                      className="w-full"
                      items={accountSelectItems}
                      value={effectiveAccountId}
                      onValueChange={setSelectedAccountId}
                    />
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="import-custom-instructions">
                    Additional instructions (optional)
                  </Label>
                  <Input
                    id="import-custom-instructions"
                    placeholder='e.g. Ignore any transactions labelled "cash cow"'
                    value={customInstructions}
                    onChange={(e) => setCustomInstructions(e.target.value)}
                  />
                </div>

                {copyError && (
                  <Alert variant="destructive">
                    <AlertCircleIcon className="size-4" />
                    <AlertDescription>{copyError}</AlertDescription>
                  </Alert>
                )}
              </div>

              <div className="flex flex-col overflow-hidden rounded-2xl border border-border bg-muted/25 lg:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5">
                  <span className="text-xs font-medium text-foreground">
                    Generated prompt preview
                  </span>
                  <div className="flex items-center gap-1.5">
                    {generatedPrompt && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => setPromptExpanded((prev) => !prev)}
                        aria-expanded={promptExpanded}
                        className="text-xs text-muted-foreground hover:text-foreground"
                      >
                        {promptExpanded ? (
                          <>
                            Collapse
                            <ChevronUpIcon
                              className="ml-1 size-3.5"
                              aria-hidden="true"
                            />
                          </>
                        ) : (
                          <>
                            Show full prompt
                            <ChevronDownIcon
                              className="ml-1 size-3.5"
                              aria-hidden="true"
                            />
                          </>
                        )}
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="xs"
                      disabled={!generatedPrompt}
                      onClick={handleCopyPrompt}
                    >
                      {copied ? (
                        <>
                          <CheckIcon
                            className="mr-1 size-3.5"
                            aria-hidden="true"
                          />
                          Copied prompt
                        </>
                      ) : (
                        <>
                          <CopyIcon
                            className="mr-1 size-3.5"
                            aria-hidden="true"
                          />
                          Copy prompt
                        </>
                      )}
                    </Button>
                    <span role="status" aria-live="polite" className="sr-only">
                      {copied ? "Prompt copied to clipboard." : ""}
                    </span>
                  </div>
                </div>
                <div className="relative flex-1">
                  <pre
                    id="generated-prompt"
                    aria-label="Generated extraction prompt"
                    className={`px-4 py-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-muted-foreground ${
                      promptExpanded
                        ? "max-h-[32rem] overflow-y-auto"
                        : "max-h-60 overflow-hidden"
                    }`}
                  >
                    {generatedPrompt ||
                      "Select an account and configure Settings to generate the prompt."}
                  </pre>
                  {generatedPrompt && !promptExpanded && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-card via-card/80 to-transparent"
                    />
                  )}
                </div>
              </div>
            </div>
          </CardContent>
          <CardFooter className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2 text-xs text-muted-foreground">
              <ShieldAlertIcon
                className="mt-0.5 size-3.5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <span>
                <strong className="font-medium text-foreground">
                  Privacy note:
                </strong>{" "}
                Manual PDF import uses whichever chat or vision model you choose
                outside this app&apos;s local-only boundary. Redact account
                numbers or personal details before uploading to a cloud chat, or
                use a local vision-capable model.
              </span>
            </div>
            <Button
              type="button"
              variant={hasCopiedPrompt ? "default" : "outline"}
              disabled={!canAdvanceStep1}
              onClick={() => setStep(2)}
              className="shrink-0"
            >
              Next: Upload or paste
              <ArrowRightIcon className="ml-1.5 size-4" />
            </Button>
          </CardFooter>
        </Card>
      )}

      {step === 2 && (
        <ImportJsonInput
          handleFileUpload={handleFileUpload}
          handleFileDrop={readJsonFile}
          rawJson={rawJson}
          updateRawJson={updateRawJson}
          onClear={handleClearJson}
          isReadingFile={isReadingFile}
          uploadedFileName={uploadedFileName}
          fileError={fileError}
          parseError={parsedResult?.error}
          invalidRows={invalidRows}
          canValidate={canValidate}
          openPreview={openPreview}
          previewCount={canPreview ? parsedResult?.rows.length : undefined}
          selectedAccount={selectedAccount}
          onBack={() => setStep(1)}
        />
      )}

      {step === 3 && importedCount !== null && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CheckCircle2Icon className="size-5 text-primary" />
              Imported {importedCount}{" "}
              {importedCount === 1 ? "transaction" : "transactions"}
            </CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-1.5">
              <span>Saved as unreviewed manual transactions</span>
              {importedAccountName && (
                <>
                  <span>on</span>
                  <Badge
                    className={
                      importedAccountType === "credit_card"
                        ? "bg-credit text-credit-foreground"
                        : "bg-wallet text-wallet-foreground"
                    }
                  >
                    {importedAccountName}
                  </Badge>
                </>
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            <Link
              href="/transactions?range=all&source=manual&unreviewed=true"
              className={buttonVariants()}
            >
              Review imported transactions
              <ArrowRightIcon className="ml-1.5 size-4" />
            </Link>
            <Button type="button" variant="outline" onClick={handleStartOver}>
              <RotateCcwIcon className="mr-1.5 size-4" />
              Import another statement
            </Button>
          </CardContent>
        </Card>
      )}

      {step === 3 && importedCount === null && parsedResult && (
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
                    {selectedAccount.type === "credit_card"
                      ? "Credit"
                      : "Wallet"}
                  </Badge>
                )}
                <Label htmlFor="preview-account" className="sr-only">
                  Target account
                </Label>
                <AccountSelect
                  id="preview-account"
                  disabled={importMutation.isPending}
                  className="w-48"
                  items={accountSelectItems}
                  value={effectiveAccountId}
                  onValueChange={(value) => {
                    setSelectedAccountId(value)
                    setConfirmCurrencyMismatch(false)
                  }}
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
                      .map((t) =>
                        formatMinorCurrency(t.expensesMinor, t.currency)
                      )
                      .join(" · ")}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Income</dt>
                  <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                    {summaryStats.totals
                      .map((t) =>
                        formatMinorCurrency(t.incomeMinor, t.currency)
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
                    variant={
                      previewFilter === "attention" ? "secondary" : "ghost"
                    }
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
                    {selectedAccount.currency}. Switch the target account above
                    or confirm below before importing.
                  </p>
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                    <Checkbox
                      checked={confirmCurrencyMismatch}
                      disabled={importMutation.isPending}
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
                    valid {selectedValidRows.length === 1 ? "row" : "rows"} now
                    or go back to edit the output.
                  </span>
                </div>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={importMutation.isPending}
                  onClick={() => setStep(2)}
                >
                  Edit output
                </Button>
              </div>
            )}

            {importMutation.isError && (
              <Alert variant="destructive">
                <AlertCircleIcon className="size-4" />
                <AlertTitle>Import failed</AlertTitle>
                <AlertDescription>
                  {importMutation.error instanceof Error
                    ? importMutation.error.message
                    : "Failed to import transactions."}
                </AlertDescription>
              </Alert>
            )}

            <ImportPreviewTable
              allVisibleValidSelected={allVisibleValidSelected}
              someVisibleValidSelected={someVisibleValidSelected}
              importPending={importMutation.isPending}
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
              disabled={importMutation.isPending}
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
                importMutation.isPending ||
                (mismatchedCurrencies.length > 0 && !confirmCurrencyMismatch)
              }
              onClick={submitImport}
            >
              {importMutation.isPending
                ? "Importing..."
                : `Import ${selectedValidRows.length} ${selectedValidRows.length === 1 ? "transaction" : "transactions"}${selectedAccount ? ` to ${selectedAccount.name}` : ""}`}
            </Button>
          </CardFooter>
        </Card>
      )}
    </PageLayout>
  )
}
