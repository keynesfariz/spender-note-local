"use client"

import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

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
import { Separator } from "@/components/ui/separator"
import { llmModelsQuery } from "@/lib/api/settings"
import { syncStatusQuery } from "@/lib/api/sync"
import { type SavedSettingsView } from "@/lib/api/types.generated"
import {
  buildModelItems,
  DEFAULT_LLM_BASE_URL,
  INITIAL_DRAFT,
  resolveLlmFormValues,
  resolveProbeState,
  resolveSyncQueueProps,
  type LlmDraftState,
} from "./llm-settings-helpers"
import {
  LlmExtractionQueueSection,
  LlmServerForm,
} from "./llm-settings-sections"
import {
  useLlmSettingsMutations,
  type LlmFeedbackState,
} from "./use-llm-settings"

export function LlmSettingsTab({
  settings,
}: {
  settings: SavedSettingsView | undefined
}) {
  const syncStatus = useQuery(syncStatusQuery())
  const models = useQuery(llmModelsQuery())

  const [draft, setDraft] = useState<LlmDraftState>(INITIAL_DRAFT)
  const [feedback, setFeedback] = useState<LlmFeedbackState>({
    llmMessage: null,
    modelTestResult: null,
  })

  const { baseUrl, llmModel, assistantModel, timeoutMs, savedBaseUrl } = resolveLlmFormValues(
    draft,
    settings
  )
  const syncQueue = resolveSyncQueueProps(syncStatus.data)
  const probe = resolveProbeState(draft, baseUrl, savedBaseUrl, models.data)
  const modelItems = buildModelItems(probe.availableModels, llmModel)

  const { llmMutation, probeModelsMutation, testModelMutation } =
    useLlmSettingsMutations({ setDraft, setFeedback })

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
          values={{
            baseUrl,
            llmModel,
            assistantModel,
            timeoutMs,
            probe,
            modelItems,
            customModelMode: draft.customModelMode,
          }}
          status={{
            isSaving: llmMutation.isPending,
            isTesting: testModelMutation.isPending,
            isSyncRunning: syncQueue.isRunning,
          }}
          handlers={{
            onBaseUrlChange: (value) =>
              setDraft((prev) => ({ ...prev, baseUrl: value })),
            onToggleCustomMode: () =>
              setDraft((prev) => ({
                ...prev,
                customModelMode: !prev.customModelMode,
              })),
            onModelChange: (model) => setDraft((prev) => ({ ...prev, model })),
            onAssistantModelChange: (model) =>
              setDraft((prev) => ({ ...prev, assistantModel: model })),
            onTimeoutChange: (value) =>
              setDraft((prev) => ({ ...prev, timeoutMs: value })),
            onSubmit: (e) => {
              e.preventDefault()
              setFeedback((prev) => ({ ...prev, llmMessage: null }))
              llmMutation.mutate({
                llm_base_url: baseUrl,
                llm_model: llmModel.trim() || null,
                llm_assistant_model: assistantModel.trim(),
                llm_timeout_ms: timeoutMs || 60000,
              })
            },
            onTestConnection: () => {
              setFeedback((prev) => ({ ...prev, modelTestResult: null }))
              testModelMutation.mutate({
                llm_base_url: baseUrl,
                llm_model: llmModel.trim(),
                llm_timeout_ms: timeoutMs || 60000,
              })
            },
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
