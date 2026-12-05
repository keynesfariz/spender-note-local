"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState } from "react"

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

const DEFAULT_LLM_BASE_URL = "http://localhost:9931/v1"
const EMPTY_MODELS: readonly string[] = []

type LlmDraftState = {
  baseUrl: string | null
  model: string | null
  customModelMode: boolean
  timeoutMs: number | null
  probed: {
    baseUrl: string
    availableModels: string[]
    serverReachable: boolean
    serverError: string | null
  } | null
}

const INITIAL_DRAFT: LlmDraftState = {
  baseUrl: null,
  model: null,
  customModelMode: false,
  timeoutMs: null,
  probed: null,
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
    queueMessage: string | null
  }>({
    llmMessage: null,
    modelTestResult: null,
    queueMessage: null,
  })

  const baseUrl =
    draft.baseUrl ?? settings?.llm_base_url ?? DEFAULT_LLM_BASE_URL
  const llmModel = draft.model ?? settings?.llm_model ?? ""
  const timeoutMs = draft.timeoutMs ?? settings?.llm_timeout_ms ?? 60000

  const activeProbe =
    draft.probed && draft.probed.baseUrl === baseUrl.trim()
      ? draft.probed
      : null
  const savedProbe =
    !draft.baseUrl || draft.baseUrl.trim() === settings?.llm_base_url
      ? models.data
      : undefined
  const probe = activeProbe ?? savedProbe
  const availableModels = probe?.availableModels ?? EMPTY_MODELS
  const serverReachable = probe?.serverReachable ?? false
  const serverError = probe?.serverError ?? null

  const modelItems = useMemo(() => {
    const base = availableModels.map((id) => ({
      value: id,
      label: id,
    }))
    if (llmModel && !base.some((item) => item.value === llmModel)) {
      base.push({ value: llmModel, label: llmModel })
    }
    return base
  }, [availableModels, llmModel])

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

  const retryMutation = useMutation({
    mutationFn: retryFailedExtractionsApi,
    onSuccess: () => {
      setFeedback((prev) => ({ ...prev, queueMessage: null }))
      void queryClient.invalidateQueries({ queryKey: ["sync-status"] })
    },
    onError: (err) => {
      setFeedback((prev) => ({
        ...prev,
        queueMessage:
          err instanceof Error ? err.message : "Could not start retry.",
      }))
    },
  })

  const dismissQueueMutation = useMutation({
    mutationFn: dismissPendingQueueApi,
    onSuccess: () => {
      setFeedback((prev) => ({ ...prev, queueMessage: null }))
      void queryClient.invalidateQueries({ queryKey: ["sync-status"] })
    },
    onError: (err) => {
      setFeedback((prev) => ({
        ...prev,
        queueMessage:
          err instanceof Error
            ? err.message
            : "Could not dismiss pending queue.",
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
        <form
          className="grid gap-4 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault()
            setFeedback((prev) => ({ ...prev, llmMessage: null }))
            llmMutation.mutate({
              llm_base_url: baseUrl,
              llm_model: llmModel.trim() || null,
              llm_timeout_ms: timeoutMs || 60000,
            })
          }}
        >
          <Field className="sm:col-span-3">
            <FieldLabel>Server URL</FieldLabel>
            <Input
              type="url"
              placeholder={DEFAULT_LLM_BASE_URL}
              value={baseUrl}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, baseUrl: e.target.value }))
              }
            />
            {!serverReachable && serverError && (
              <FieldDescription>
                Server unreachable: {serverError}
              </FieldDescription>
            )}
          </Field>

          <Field className="sm:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <FieldLabel>Model</FieldLabel>
              {availableModels.length > 0 && (
                <button
                  type="button"
                  className="text-xs text-muted-foreground underline hover:text-foreground"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      customModelMode: !prev.customModelMode,
                    }))
                  }
                >
                  {draft.customModelMode
                    ? "Choose from server list"
                    : "Enter model ID manually"}
                </button>
              )}
            </div>
            {availableModels.length > 0 && !draft.customModelMode ? (
              <Select
                items={modelItems}
                value={llmModel || null}
                onValueChange={(v) =>
                  setDraft((prev) => ({ ...prev, model: v ?? "" }))
                }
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
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, model: e.target.value }))
                }
              />
            )}
            {!llmModel && (
              <FieldDescription>
                Start llama.app (or your local server), click Refresh models,
                and select a model before syncing.
              </FieldDescription>
            )}
          </Field>

          <Field>
            <FieldLabel>Per-email timeout (ms)</FieldLabel>
            <Input
              type="number"
              min={1000}
              max={600000}
              step={1000}
              value={timeoutMs}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  timeoutMs: Number(e.target.value),
                }))
              }
            />
          </Field>

          <div className="flex items-end gap-2 sm:col-span-3">
            <Button type="submit" size="sm" disabled={llmMutation.isPending}>
              Save server settings
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={
                syncStatus.data?.isRunning ||
                testModelMutation.isPending ||
                !llmModel.trim()
              }
              onClick={() => {
                setFeedback((prev) => ({ ...prev, modelTestResult: null }))
                testModelMutation.mutate({
                  llm_base_url: baseUrl,
                  llm_model: llmModel.trim(),
                  llm_timeout_ms: timeoutMs || 60000,
                })
              }}
            >
              {testModelMutation.isPending ? "Testing..." : "Test connection"}
            </Button>
          </div>
        </form>

        {feedback.llmMessage && (
          <p className="text-sm">{feedback.llmMessage}</p>
        )}
        {feedback.modelTestResult && (
          <Alert>
            <AlertDescription>{feedback.modelTestResult}</AlertDescription>
          </Alert>
        )}

        <Separator />

        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-muted-foreground">
            Extraction queue: {syncStatus.data?.pendingEmailCount ?? 0} pending,{" "}
            {syncStatus.data?.failedEmailCount ?? 0} failed
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={
                syncStatus.data?.isRunning ||
                retryMutation.isPending ||
                dismissQueueMutation.isPending ||
                ((syncStatus.data?.pendingEmailCount ?? 0) === 0 &&
                  (syncStatus.data?.failedEmailCount ?? 0) === 0)
              }
              onClick={() => retryMutation.mutate()}
            >
              Retry pending &amp; failed
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={
                syncStatus.data?.isRunning ||
                retryMutation.isPending ||
                dismissQueueMutation.isPending ||
                ((syncStatus.data?.pendingEmailCount ?? 0) === 0 &&
                  (syncStatus.data?.failedEmailCount ?? 0) === 0)
              }
              onClick={() => dismissQueueMutation.mutate()}
            >
              Dismiss pending queue
            </Button>
          </div>
        </div>

        {feedback.queueMessage && (
          <Alert variant="destructive">
            <AlertDescription>{feedback.queueMessage}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  )
}
