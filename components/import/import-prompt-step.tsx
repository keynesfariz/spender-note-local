import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CopyIcon,
  ShieldAlertIcon,
  SparklesIcon,
} from "lucide-react"
import Link from "next/link"
import { useMemo } from "react"
import { useShallow } from "zustand/react/shallow"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { useTemporaryMessage } from "@/hooks/use-toast-timer"
import { buildManualImportPrompt } from "@/lib/manual-import"
import { useManualImportStore } from "@/stores/manual-import-store"
import { AccountSelect } from "./import-account-select"

function TargetAccountField({
  accountsLoading,
  hasAccounts,
  accountSelectItems,
  effectiveAccountId,
  onSelectAccount,
}: {
  accountsLoading: boolean
  hasAccounts: boolean
  accountSelectItems: Array<{ value: string; label: string }>
  effectiveAccountId: string
  onSelectAccount: (accountId: string) => void
}) {
  if (accountsLoading) {
    return (
      <Skeleton
        role="status"
        aria-label="Loading accounts"
        className="h-9 w-full rounded-lg"
      />
    )
  }

  if (!hasAccounts) {
    return (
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
    )
  }

  return (
    <AccountSelect
      id="import-account"
      className="w-full"
      items={accountSelectItems}
      value={effectiveAccountId}
      onValueChange={onSelectAccount}
    />
  )
}

function PromptExpandButton({
  promptExpanded,
  onToggleExpanded,
}: {
  promptExpanded: boolean
  onToggleExpanded: () => void
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="xs"
      onClick={onToggleExpanded}
      aria-expanded={promptExpanded}
      className="text-xs text-muted-foreground hover:text-foreground"
    >
      {promptExpanded ? "Collapse" : "Show full prompt"}
      {promptExpanded ? (
        <ChevronUpIcon className="ml-1 size-3.5" aria-hidden="true" />
      ) : (
        <ChevronDownIcon className="ml-1 size-3.5" aria-hidden="true" />
      )}
    </Button>
  )
}

function PromptCopyButton({
  hasPrompt,
  copied,
  onCopyPrompt,
}: {
  hasPrompt: boolean
  copied: boolean
  onCopyPrompt: () => void
}) {
  return (
    <>
      <Button
        type="button"
        size="xs"
        disabled={!hasPrompt}
        onClick={onCopyPrompt}
      >
        {copied ? (
          <CheckIcon className="mr-1 size-3.5" aria-hidden="true" />
        ) : (
          <CopyIcon className="mr-1 size-3.5" aria-hidden="true" />
        )}
        {copied ? "Copied prompt" : "Copy prompt"}
      </Button>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? "Prompt copied to clipboard." : ""}
      </span>
    </>
  )
}

function PromptPreviewActions({
  hasPrompt,
  promptExpanded,
  copied,
  onToggleExpanded,
  onCopyPrompt,
}: {
  hasPrompt: boolean
  promptExpanded: boolean
  copied: boolean
  onToggleExpanded: () => void
  onCopyPrompt: () => void
}) {
  return (
    <div className="flex items-center gap-1.5">
      {hasPrompt && (
        <PromptExpandButton
          promptExpanded={promptExpanded}
          onToggleExpanded={onToggleExpanded}
        />
      )}
      <PromptCopyButton
        hasPrompt={hasPrompt}
        copied={copied}
        onCopyPrompt={onCopyPrompt}
      />
    </div>
  )
}

const PROMPT_FALLBACK_TEXT =
  "Select an account and configure Settings to generate the prompt."

function GeneratedPromptPreview({
  generatedPrompt,
  promptExpanded,
  copied,
  onToggleExpanded,
  onCopyPrompt,
}: {
  generatedPrompt: string
  promptExpanded: boolean
  copied: boolean
  onToggleExpanded: () => void
  onCopyPrompt: () => void
}) {
  const scrollClass = promptExpanded
    ? "max-h-[32rem] overflow-y-auto"
    : "max-h-60 overflow-hidden"
  const showFade = Boolean(generatedPrompt && !promptExpanded)

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-border bg-muted/25 lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5">
        <span className="text-xs font-medium text-foreground">
          Generated prompt preview
        </span>
        <PromptPreviewActions
          hasPrompt={Boolean(generatedPrompt)}
          promptExpanded={promptExpanded}
          copied={copied}
          onToggleExpanded={onToggleExpanded}
          onCopyPrompt={onCopyPrompt}
        />
      </div>
      <div className="relative flex-1">
        <pre
          id="generated-prompt"
          aria-label="Generated extraction prompt"
          className={`px-4 py-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-muted-foreground ${scrollClass}`}
        >
          {generatedPrompt || PROMPT_FALLBACK_TEXT}
        </pre>
        {showFade && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-linear-to-t from-card via-card/80 to-transparent"
          />
        )}
      </div>
    </div>
  )
}

function PromptStepFooter({
  hasCopiedPrompt,
  canAdvanceStep1,
  onNext,
}: {
  hasCopiedPrompt: boolean
  canAdvanceStep1: boolean
  onNext: () => void
}) {
  return (
    <CardFooter className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-2 text-xs text-muted-foreground">
        <ShieldAlertIcon
          className="mt-0.5 size-3.5 shrink-0 text-primary"
          aria-hidden="true"
        />
        <span>
          <strong className="font-medium text-foreground">Privacy note:</strong>{" "}
          Manual PDF import uses whichever chat or vision model you choose
          outside this app&apos;s local-only boundary. Redact account numbers or
          personal details before uploading to a cloud chat, or use a local
          vision-capable model.
        </span>
      </div>
      <Button
        type="button"
        variant={hasCopiedPrompt ? "default" : "outline"}
        disabled={!canAdvanceStep1}
        onClick={onNext}
        className="shrink-0"
      >
        Next: Upload or paste
        <ArrowRightIcon className="ml-1.5 size-4" />
      </Button>
    </CardFooter>
  )
}

export function ImportPromptStep({
  accounts,
  accountsLoading,
  accountSelectItems,
  effectiveAccountId,
  selectedAccount,
  isConfigured,
  currency,
  timezone,
  categoryNames,
  tagNames,
  canAdvanceStep1,
}: {
  accounts: ReadonlyArray<{
    id: string
    name: string
    type: string
    currency: string
  }>
  accountsLoading: boolean
  accountSelectItems: Array<{ value: string; label: string }>
  effectiveAccountId: string
  selectedAccount?: {
    id: string
    name: string
    type: string
    currency: string
  }
  isConfigured: boolean
  currency: string
  timezone: string
  categoryNames: string[]
  tagNames: string[]
  canAdvanceStep1: boolean
}) {
  const {
    setStep,
    setSelectedAccountId,
    customInstructions,
    setCustomInstructions,
    hasCopiedPrompt,
    setHasCopiedPrompt,
    copyError,
    setCopyError,
    promptExpanded,
    togglePromptExpanded,
  } = useManualImportStore(
    useShallow((s) => ({
      setStep: s.setStep,
      setSelectedAccountId: s.setSelectedAccountId,
      customInstructions: s.customInstructions,
      setCustomInstructions: s.setCustomInstructions,
      hasCopiedPrompt: s.hasCopiedPrompt,
      setHasCopiedPrompt: s.setHasCopiedPrompt,
      copyError: s.copyError,
      setCopyError: s.setCopyError,
      promptExpanded: s.promptExpanded,
      togglePromptExpanded: s.togglePromptExpanded,
    }))
  )

  const { message: copied, show: showCopied } =
    useTemporaryMessage<boolean>(2000)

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

  async function handleCopyPrompt() {
    if (!generatedPrompt) return
    setCopyError("")
    try {
      await navigator.clipboard.writeText(generatedPrompt)
      showCopied(true)
      setHasCopiedPrompt(true)
    } catch {
      setCopyError(
        "Could not copy automatically. Click 'Show full prompt' below to copy manually."
      )
    }
  }

  return (
    <Card className="gap-5 pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border/60 bg-summary px-6 py-3.5">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <SparklesIcon className="size-4 text-muted-foreground" />
          Prepare extraction prompt
        </CardTitle>
        <CardDescription className="text-xs">
          Configure your target account on the left; copy the live prompt on the
          right.
        </CardDescription>
      </div>
      <CardContent>
        <div className="grid gap-6 lg:grid-cols-3 lg:items-stretch">
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="import-account">Target account</Label>
              <TargetAccountField
                accountsLoading={accountsLoading}
                hasAccounts={accounts.length > 0}
                accountSelectItems={accountSelectItems}
                effectiveAccountId={effectiveAccountId}
                onSelectAccount={setSelectedAccountId}
              />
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

          <GeneratedPromptPreview
            generatedPrompt={generatedPrompt}
            promptExpanded={promptExpanded}
            copied={Boolean(copied)}
            onToggleExpanded={togglePromptExpanded}
            onCopyPrompt={handleCopyPrompt}
          />
        </div>
      </CardContent>
      <PromptStepFooter
        hasCopiedPrompt={hasCopiedPrompt}
        canAdvanceStep1={canAdvanceStep1}
        onNext={() => setStep(2)}
      />
    </Card>
  )
}
