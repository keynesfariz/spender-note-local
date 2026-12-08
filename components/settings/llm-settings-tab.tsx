"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState, type SubmitEvent } from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import {
  llmModelsQuery,
  probeLlmModelsApi,
  testLlmModelApi,
  updateLlmSettingsApi,
} from "@/lib/api/settings"
import {
  dismissPendingQueueApi,
  retryFailedExtractionsApi,
  syncStatusQuery,
} from "@/lib/api/sync"
import { type SavedSettingsView } from "@/lib/api/types.generated"
import { type SelectOption } from "./settings-select-field"

const DEFAULT_LLM_BASE_URL = "http://localhost:9931/v1"

type LlmProbeResult = {
  availableModels: readonly string[]
  serverReachable: boolean
  serverError: string | null
}

const EMPTY_PROBE: LlmProbeResult = {
  availableModels: [],
  serverReachable: false,
  serverError: null,
}

type LlmDraftState = {
  baseUrl: string | null
  model: string | null
  customModelMode: boolean
  timeoutMs: number | null
  probed: (LlmProbeResult & { baseUrl: string }) | null
}

const INITIAL_DRAFT: LlmDraftState = {
  baseUrl: null,
  model: null,
  customModelMode: false,
  timeoutMs: null,
  probed: null,
}

function resolveProbeState(
  draft: LlmDraftState,
  baseUrl: string,
  savedBaseUrl: string | undefined,
  modelsData: LlmProbeResult | undefined
): LlmProbeResult {
  if (draft.probed && draft.probed.baseUrl === baseUrl.trim()) {
    return draft.probed
  }
  const matchesSaved = !draft.baseUrl || draft.baseUrl.trim() === savedBaseUrl
  if (matchesSaved && modelsData) {
    return modelsData
  }
  return EMPTY_PROBE
}

function LlmModelField({
  llmModel,
  availableModels,
  modelItems,
  customModelMode,
  onToggleCustomMode,
  onModelChange,
}: {
  llmModel: string
  availableModels: readonly string[]
  modelItems: readonly SelectOption[]
  customModelMode: boolean
  onToggleCustomMode: () => void
  onModelChange: (value: string) => void
}) {
  const hasServerModels = availableModels.length > 0

  return (
    <Field className="sm:col-span-2">
      <div className="flex items-center justify-between gap-2">
        <FieldLabel>Model</FieldLabel>
        {hasServerModels && (
          <button
            type="button"
            className="text-xs text-muted-foreground underline hover:text-foreground"
            onClick={onToggleCustomMode}
          >
            {customModelMode
              ? "Choose from server list"
              : "Enter model ID manually"}
          </button>
        )}
      </div>
      {hasServerModels && !customModelMode ? (
        <Select
          items={modelItems}
          value={llmModel || null}
          onValueChange={(v) => onModelChange(v ?? "")}
        >
          <SelectTrigger className="w-full" aria-label="Selected model">
            <SelectValue placeholder="Select a model from your local server..." />
          </SelectTrigger>
          <SelectContent>
            {modelItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <Input
          type="text"
          placeholder="Enter model ID (e.g. qwen2.5-3b-instruct)"
          value={llmModel}
          onChange={(e) => onModelChange(e.target.value)}
        />
      )}
      {!llmModel && (
        <FieldDescription>
          Start llama.app (or your local server), click Refresh models, and
          select a model before syncing.
        </FieldDescription>
      )}
    </Field>
  )
}

function LlmServerForm({
  baseUrl,
  llmModel,
  timeoutMs,
  probe,
  modelItems,
  customModelMode,
  isSaving,
  isTesting,
  isSyncRunning,
  onBaseUrlChange,
  onToggleCustomMode,
  onModelChange,
  onTimeoutChange,
  onSubmit,
  onTestConnection,
}: {
  baseUrl: string
  llmModel: string
  timeoutMs: number
  probe: LlmProbeResult
  modelItems: readonly SelectOption[]
  customModelMode: boolean
  isSaving: boolean
  isTesting: boolean
  isSyncRunning: boolean
  onBaseUrlChange: (value: string) => void
  onToggleCustomMode: () => void
  onModelChange: (value: string) => void
  onTimeoutChange: (value: number) => void
  onSubmit: (e: SubmitEvent<HTMLFormElement>) => void
  onTestConnection: () => void
}) {
  return (
    <form className="grid gap-4 sm:grid-cols-3" onSubmit={onSubmit}>
      <Field className="sm:col-span-3">
        <FieldLabel>Server URL</FieldLabel>
        <Input
          type="url"
          placeholder={DEFAULT_LLM_BASE_URL}
          value={baseUrl}
          onChange={(e) => onBaseUrlChange(e.target.value)}
        />
        {!probe.serverReachable && probe.serverError && (
          <FieldDescription>
            Server unreachable: {probe.serverError}
          </FieldDescription>
        )}
      </Field>

      <LlmModelField
        llmModel={llmModel}
        availableModels={probe.availableModels}
        modelItems={modelItems}
        customModelMode={customModelMode}
        onToggleCustomMode={onToggleCustomMode}
        onModelChange={onModelChange}
      />

      <Field>
        <FieldLabel>Per-email timeout (ms)</FieldLabel>
        <Input
          type="number"
          min={1000}
          max={600000}
          step={1000}
          value={timeoutMs}
          onChange={(e) => onTimeoutChange(Number(e.target.value))}
        />
      </Field>

      <div className="flex items-end gap-2 sm:col-span-3">
        <Button type="submit" size="sm" disabled={isSaving}>
          Save server settings
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isSyncRunning || isTesting || !llmModel.trim()}
          onClick={onTestConnection}
        >
          {isTesting ? "Testing..." : "Test connection"}
        </Button>
      </div>
    </form>
  )
}

function LlmExtractionQueueSection({
  isRunning,
  pendingCount,
  failedCount,
}: {
  isRunning: boolean
  pendingCount: number
  failedCount: number
}) {
  const queryClient = useQueryClient()
  const [queueMessage, setQueueMessage] = useState<string | null>(null)

  const handleQueueSuccess = () => {
    setQueueMessage(null)
    void queryClient.invalidateQueries({ queryKey: ["sync-status"] })
  }

  const handleQueueError = (err: unknown, fallback: string) => {
    setQueueMessage(err instanceof Error ? err.message : fallback)
  }

  const retryMutation = useMutation({
    mutationFn: retryFailedExtractionsApi,
    onSuccess: handleQueueSuccess,
    onError: (err) => handleQueueError(err, "Could not start retry."),
  })

  const dismissQueueMutation = useMutation({
    mutationFn: dismissPendingQueueApi,
    onSuccess: handleQueueSuccess,
    onError: (err) =>
      handleQueueError(err, "Could not dismiss pending queue."),
  })

  const isMutating = retryMutation.isPending || dismissQueueMutation.isPending
  const isEmpty = pendingCount === 0 && failedCount === 0
  const queueActionsDisabled = isRunning || isMutating || isEmpty

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <span className="text-muted-foreground">
          Extraction queue: {pendingCount} pending, {failedCount} failed
        </span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={queueActionsDisabled}
            onClick={() => retryMutation.mutate()}
          >
            Retry pending &amp; failed
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={queueActionsDisabled}
            onClick={() => dismissQueueMutation.mutate()}
          >
            Dismiss pending queue
          </Button>
        </div>
      </div>

      {queueMessage && (
        <Alert variant="destructive">
          <AlertDescription>{queueMessage}</AlertDescription>
        </Alert>
      )}
    </>
  )
}

const DEFAULT_LLM_SETTINGS = {
  llm_base_url: DEFAULT_LLM_BASE_URL,
  llm_model: "",
  llm_timeout_ms: 60000,
} as const

function resolveLlmFormValues(
  draft: LlmDraftState,
  settings: SavedSettingsView | undefined
) {
  const base = settings ?? DEFAULT_LLM_SETTINGS
  return {
    baseUrl: draft.baseUrl ?? base.llm_base_url,
    llmModel: draft.model ?? base.llm_model ?? "",
    timeoutMs: draft.timeoutMs ?? base.llm_timeout_ms,
    savedBaseUrl: settings?.llm_base_url,
  }
}

function resolveSyncQueueProps(
  data:
    | {
        isRunning: boolean
        pendingEmailCount: number
        failedEmailCount: number
      }
    | undefined
) {
  if (!data) {
    return { isRunning: false, pendingCount: 0, failedCount: 0 }
  }
  return {
    isRunning: data.isRunning,
    pendingCount: data.pendingEmailCount,
    failedCount: data.failedEmailCount,
  }
}

export function LlmSettingsTab({
  settings,
}: {
  settings: SavedSettingsView | undefined
}) {
  const queryClient = useQueryClient()
  const syncStatus = useQuery(syncStatusQuery())
  const models = useQuery(llmModelsQuery())

  const [draft, setDraft] = useState<LlmDraftState>(INITIAL_DRAFT)
  const [feedback, setFeedback] = useState<{
    llmMessage: string | null
    modelTestResult: string | null
  }>({
    llmMessage: null,
    modelTestResult: null,
  })

  const { baseUrl, llmModel, timeoutMs, savedBaseUrl } = resolveLlmFormValues(
    draft,
    settings
  )
  const syncQueue = resolveSyncQueueProps(syncStatus.data)
  const probe = resolveProbeState(draft, baseUrl, savedBaseUrl, models.data)

  const modelItems = useMemo(() => {
    const base = probe.availableModels.map((id) => ({ value: id, label: id }))
    if (llmModel && !base.some((item) => item.value === llmModel)) {
      base.push({ value: llmModel, label: llmModel })
    }
    return base
  }, [probe.availableModels, llmModel])

  const llmMutation = useMutation({
    mutationFn: updateLlmSettingsApi,
    onSuccess: () => {
      setDraft((prev) => ({
        ...INITIAL_DRAFT,
        customModelMode: prev.customModelMode,
      }))
      setFeedback((prev) => ({
        ...prev,
        llmMessage: "LLM server settings saved.",
      }))
      void queryClient.invalidateQueries({ queryKey: ["settings"] })
    },
    onError: (err) => {
      setFeedback((prev) => ({
        ...prev,
        llmMessage:
          err instanceof Error
            ? err.message
            : "Failed to save LLM server settings.",
      }))
    },
  })

  const probeModelsMutation = useMutation({
    mutationFn: (url: string) => probeLlmModelsApi(url),
    onSuccess: (res, queriedUrl) => {
      setDraft((prev) => ({
        ...prev,
        probed: {
          baseUrl: queriedUrl.trim(),
          availableModels: res.availableModels,
          serverReachable: res.serverReachable,
          serverError: res.serverError,
        },
      }))
    },
  })

  const testModelMutation = useMutation({
    mutationFn: testLlmModelApi,
    onSuccess: (res) => {
      setFeedback((prev) => ({
        ...prev,
        modelTestResult: `Connected to ${res.baseUrl} and verified model "${res.model}".`,
      }))
    },
    onError: (err) => {
      setFeedback((prev) => ({
        ...prev,
        modelTestResult:
          err instanceof Error ? err.message : "Connection test failed.",
      }))
    },
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Local LLM Server</CardTitle>
        <CardDescription>
          OpenAI-compatible local endpoint (defaults to llama.app at{" "}
          {DEFAULT_LLM_BASE_URL})
        </CardDescription>
        <CardAction>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={probeModelsMutation.isPending}
            onClick={() => probeModelsMutation.mutate(baseUrl)}
          >
            {probeModelsMutation.isPending ? "Refreshing..." : "Refresh models"}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        <LlmServerForm
          baseUrl={baseUrl}
          llmModel={llmModel}
          timeoutMs={timeoutMs}
          probe={probe}
          modelItems={modelItems}
          customModelMode={draft.customModelMode}
          isSaving={llmMutation.isPending}
          isTesting={testModelMutation.isPending}
          isSyncRunning={syncQueue.isRunning}
          onBaseUrlChange={(value) =>
            setDraft((prev) => ({ ...prev, baseUrl: value }))
          }
          onToggleCustomMode={() =>
            setDraft((prev) => ({
              ...prev,
              customModelMode: !prev.customModelMode,
            }))
          }
          onModelChange={(model) => setDraft((prev) => ({ ...prev, model }))}
          onTimeoutChange={(value) =>
            setDraft((prev) => ({ ...prev, timeoutMs: value }))
          }
          onSubmit={(e) => {
            e.preventDefault()
            setFeedback((prev) => ({ ...prev, llmMessage: null }))
            llmMutation.mutate({
              llm_base_url: baseUrl,
              llm_model: llmModel.trim() || null,
              llm_timeout_ms: timeoutMs || 60000,
            })
          }}
          onTestConnection={() => {
            setFeedback((prev) => ({ ...prev, modelTestResult: null }))
            testModelMutation.mutate({
              llm_base_url: baseUrl,
              llm_model: llmModel.trim(),
              llm_timeout_ms: timeoutMs || 60000,
            })
          }}
        />

        {feedback.llmMessage && (
          <p className="text-sm">{feedback.llmMessage}</p>
        )}
        {feedback.modelTestResult && (
          <Alert>
            <AlertDescription>{feedback.modelTestResult}</AlertDescription>
          </Alert>
        )}

        <Separator />

        <LlmExtractionQueueSection
          isRunning={syncQueue.isRunning}
          pendingCount={syncQueue.pendingCount}
          failedCount={syncQueue.failedCount}
        />
      </CardContent>
    </Card>
  )
}
