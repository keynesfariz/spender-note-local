"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { Dispatch, SetStateAction } from "react"

import {
  probeLlmModelsApi,
  testLlmModelApi,
  updateLlmSettingsApi,
} from "@/lib/api/settings"
import { INITIAL_DRAFT, type LlmDraftState } from "./llm-settings-helpers"

export type LlmFeedbackState = {
  llmMessage: string | null
  modelTestResult: string | null
}

export function useLlmSettingsMutations({
  setDraft,
  setFeedback,
}: {
  setDraft: Dispatch<SetStateAction<LlmDraftState>>
  setFeedback: Dispatch<SetStateAction<LlmFeedbackState>>
}) {
  const queryClient = useQueryClient()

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

  return { llmMutation, probeModelsMutation, testModelMutation }
}
