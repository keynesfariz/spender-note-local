import { type SavedSettingsView } from "@/lib/api/types.generated"
import { type SelectOption } from "./settings-select-field"

export const DEFAULT_LLM_BASE_URL = "http://localhost:9931/v1"

export type LlmProbeResult = {
  availableModels: readonly string[]
  serverReachable: boolean
  serverError: string | null
}

const EMPTY_PROBE: LlmProbeResult = {
  availableModels: [],
  serverReachable: false,
  serverError: null,
}

export type LlmDraftState = {
  baseUrl: string | null
  model: string | null
  assistantModel: string | null
  customModelMode: boolean
  timeoutMs: number | null
  probed: (LlmProbeResult & { baseUrl: string }) | null
}

export const INITIAL_DRAFT: LlmDraftState = {
  baseUrl: null,
  model: null,
  assistantModel: null,
  customModelMode: false,
  timeoutMs: null,
  probed: null,
}

const DEFAULT_LLM_SETTINGS = {
  llm_base_url: DEFAULT_LLM_BASE_URL,
  llm_model: "",
  llm_assistant_model: "",
  llm_timeout_ms: 60000,
} as const

function isSavedBaseUrlMatch(
  draftBaseUrl: string | null,
  savedBaseUrl: string | undefined
): boolean {
  if (!draftBaseUrl) return true
  return draftBaseUrl.trim() === savedBaseUrl
}

export function resolveProbeState(
  draft: LlmDraftState,
  baseUrl: string,
  savedBaseUrl: string | undefined,
  modelsData: LlmProbeResult | undefined
): LlmProbeResult {
  if (draft.probed?.baseUrl === baseUrl.trim()) {
    return draft.probed
  }
  if (modelsData && isSavedBaseUrlMatch(draft.baseUrl, savedBaseUrl)) {
    return modelsData
  }
  return EMPTY_PROBE
}

function resolveSavedLlmDefaults(settings: SavedSettingsView | undefined) {
  if (!settings) {
    return {
      baseUrl: DEFAULT_LLM_SETTINGS.llm_base_url,
      llmModel: DEFAULT_LLM_SETTINGS.llm_model,
      assistantModel: DEFAULT_LLM_SETTINGS.llm_assistant_model,
      timeoutMs: DEFAULT_LLM_SETTINGS.llm_timeout_ms,
      savedBaseUrl: undefined,
    }
  }
  return {
    baseUrl: settings.llm_base_url,
    llmModel: settings.llm_model ?? "",
    assistantModel: settings.llm_assistant_model,
    timeoutMs: settings.llm_timeout_ms,
    savedBaseUrl: settings.llm_base_url,
  }
}

function pickDraftValue<T>(draftValue: T | null, savedValue: T): T {
  return draftValue ?? savedValue
}

export function resolveLlmFormValues(
  draft: LlmDraftState,
  settings: SavedSettingsView | undefined
) {
  const saved = resolveSavedLlmDefaults(settings)
  return {
    baseUrl: pickDraftValue(draft.baseUrl, saved.baseUrl),
    llmModel: pickDraftValue(draft.model, saved.llmModel),
    assistantModel: pickDraftValue(draft.assistantModel, saved.assistantModel),
    timeoutMs: pickDraftValue(draft.timeoutMs, saved.timeoutMs),
    savedBaseUrl: saved.savedBaseUrl,
  }
}

export function resolveSyncQueueProps(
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

export function buildModelItems(
  availableModels: readonly string[],
  llmModel: string
): SelectOption[] {
  const base = availableModels.map((id) => ({ value: id, label: id }))
  if (llmModel && !base.some((item) => item.value === llmModel)) {
    base.push({ value: llmModel, label: llmModel })
  }
  return base
}
