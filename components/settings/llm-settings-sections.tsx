"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState, type SubmitEvent } from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  dismissPendingQueueApi,
  retryFailedExtractionsApi,
} from "@/lib/api/sync"
import { getErrorMessage } from "@/lib/errors"
import {
  DEFAULT_LLM_BASE_URL,
  type LlmProbeResult,
} from "./llm-settings-helpers"
import { type SelectOption } from "./settings-select-field"

function LlmModelSelect({
  llmModel,
  modelItems,
  onModelChange,
}: {
  llmModel: string
  modelItems: readonly SelectOption[]
  onModelChange: (value: string) => void
}) {
  return (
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
  )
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
  const showServerSelect = hasServerModels && !customModelMode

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
      {showServerSelect ? (
        <LlmModelSelect
          llmModel={llmModel}
          modelItems={modelItems}
          onModelChange={onModelChange}
        />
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

function LlmAssistantModelField({
  assistantModel,
  availableModels,
  modelItems,
  customModelMode,
  onAssistantModelChange,
}: {
  assistantModel: string
  availableModels: readonly string[]
  modelItems: readonly SelectOption[]
  customModelMode: boolean
  onAssistantModelChange: (value: string) => void
}) {
  const showSelect = availableModels.length > 0 && !customModelMode
  return (
    <Field className="sm:col-span-2">
      <FieldLabel>Assistant model (optional)</FieldLabel>
      {showSelect ? (
        <LlmModelSelect
          llmModel={assistantModel}
          modelItems={modelItems}
          onModelChange={onAssistantModelChange}
        />
      ) : (
        <Input
          type="text"
          placeholder="Leave empty to use the default model"
          value={assistantModel}
          onChange={(e) => onAssistantModelChange(e.target.value)}
        />
      )}
      <FieldDescription>
        Leave empty to use the default model for /assistant.
      </FieldDescription>
    </Field>
  )
}

export function LlmServerForm({
  values,
  status,
  handlers,
}: {
  values: {
    baseUrl: string
    llmModel: string
    assistantModel: string
    timeoutMs: number
    probe: LlmProbeResult
    modelItems: readonly SelectOption[]
    customModelMode: boolean
  }
  status: {
    isSaving: boolean
    isTesting: boolean
    isSyncRunning: boolean
  }
  handlers: {
    onBaseUrlChange: (value: string) => void
    onToggleCustomMode: () => void
    onModelChange: (value: string) => void
    onAssistantModelChange: (value: string) => void
    onTimeoutChange: (value: number) => void
    onSubmit: (e: SubmitEvent<HTMLFormElement>) => void
    onTestConnection: () => void
  }
}) {
  const {
    baseUrl,
    llmModel,
    assistantModel,
    timeoutMs,
    probe,
    modelItems,
    customModelMode,
  } = values
  const { isSaving, isTesting, isSyncRunning } = status
  const {
    onBaseUrlChange,
    onToggleCustomMode,
    onModelChange,
    onAssistantModelChange,
    onTimeoutChange,
    onSubmit,
    onTestConnection,
  } = handlers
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

      <LlmAssistantModelField
        assistantModel={assistantModel}
        availableModels={probe.availableModels}
        modelItems={modelItems}
        customModelMode={customModelMode}
        onAssistantModelChange={onAssistantModelChange}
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

export function LlmExtractionQueueSection({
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
    setQueueMessage(getErrorMessage(err, fallback))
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
