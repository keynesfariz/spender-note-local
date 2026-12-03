import { create } from "zustand"

import {
  parseManualImportJson,
  type ParseManualImportResult,
} from "@/lib/manual-import"

export type ManualImportWizardStep = 1 | 2 | 3
export type ManualImportPreviewFilter = "all" | "attention"
export type ManualImportParseContext = Parameters<
  typeof parseManualImportJson
>[1]

export type ManualImportValidation = {
  context: ManualImportParseContext
  result: ParseManualImportResult
}

type ManualImportState = {
  requestedStep: ManualImportWizardStep
  selectedAccountId: string
  customInstructions: string
  hasCopiedPrompt: boolean
  copyError: string
  promptExpanded: boolean
  rawJson: string
  uploadedFileName: string
  isReadingFile: boolean
  fileError: string
  inputRevision: number
  validation: ManualImportValidation | null
  previewFilter: ManualImportPreviewFilter
  confirmCurrencyMismatch: boolean
  deselectedIndices: Set<number>

  setStep: (step: ManualImportWizardStep) => void
  setSelectedAccountId: (accountId: string) => void
  setCustomInstructions: (instructions: string) => void
  setHasCopiedPrompt: (copied: boolean) => void
  setCopyError: (error: string) => void
  togglePromptExpanded: () => void
  updateRawJson: (nextJson: string) => void
  clearJson: () => void
  startFileRead: (fileName: string) => number
  failFileRead: (revision: number, error: string) => void
  finishFileRead: (
    revision: number,
    content: string,
    context: ManualImportParseContext | null
  ) => boolean
  validateAndPreview: (
    raw: string,
    context: ManualImportParseContext | null
  ) => void
  setPreviewFilter: (filter: ManualImportPreviewFilter) => void
  setConfirmCurrencyMismatch: (confirmed: boolean) => void
  toggleRowSelection: (index: number, checked: boolean) => void
  toggleAllVisibleValid: (indices: number[], checked: boolean) => void
  bumpInputRevision: () => void
  onImportSuccess: () => void
  startOver: () => void
}

function createEmptyValidationState() {
  return {
    isReadingFile: false,
    fileError: "",
    validation: null as ManualImportValidation | null,
    previewFilter: "all" as ManualImportPreviewFilter,
    confirmCurrencyMismatch: false,
    deselectedIndices: new Set<number>(),
  }
}

export const useManualImportStore = create<ManualImportState>((set, get) => ({
  requestedStep: 1,
  selectedAccountId: "",
  customInstructions: "",
  hasCopiedPrompt: false,
  copyError: "",
  promptExpanded: false,
  rawJson: "",
  uploadedFileName: "",
  isReadingFile: false,
  fileError: "",
  inputRevision: 0,
  validation: null,
  previewFilter: "all",
  confirmCurrencyMismatch: false,
  deselectedIndices: new Set<number>(),

  setStep: (step) => set({ requestedStep: step }),

  setSelectedAccountId: (accountId) =>
    set({ selectedAccountId: accountId, confirmCurrencyMismatch: false }),

  setCustomInstructions: (instructions) =>
    set({ customInstructions: instructions }),

  setHasCopiedPrompt: (copied) => set({ hasCopiedPrompt: copied }),

  setCopyError: (error) => set({ copyError: error }),

  togglePromptExpanded: () =>
    set((state) => ({ promptExpanded: !state.promptExpanded })),

  updateRawJson: (nextJson) =>
    set((state) => ({
      inputRevision: state.inputRevision + 1,
      rawJson: nextJson,
      ...createEmptyValidationState(),
    })),

  clearJson: () =>
    set((state) => ({
      inputRevision: state.inputRevision + 1,
      uploadedFileName: "",
      rawJson: "",
      ...createEmptyValidationState(),
    })),

  startFileRead: (fileName) => {
    const nextRevision = get().inputRevision + 1
    set({
      inputRevision: nextRevision,
      uploadedFileName: fileName,
      isReadingFile: true,
      fileError: "",
    })
    return nextRevision
  },

  failFileRead: (revision, error) =>
    set((state) =>
      state.inputRevision === revision
        ? { isReadingFile: false, fileError: error }
        : state
    ),

  finishFileRead: (revision, content, context) => {
    if (get().inputRevision !== revision) return false
    const trimmed = content.trim()
    if (!trimmed) {
      set((state) => ({
        inputRevision: state.inputRevision + 1,
        rawJson: content,
        ...createEmptyValidationState(),
        fileError: "The JSON file is empty.",
      }))
      return true
    }
    const result = context ? parseManualImportJson(content, context) : null
    set((state) => ({
      inputRevision: state.inputRevision + 1,
      rawJson: content,
      ...createEmptyValidationState(),
      validation: result && context ? { context, result } : null,
      requestedStep:
        result && !result.error && result.rows.length > 0
          ? 3
          : state.requestedStep,
    }))
    return true
  },

  validateAndPreview: (raw, context) => {
    if (!context || !raw.trim()) return
    const result = parseManualImportJson(raw, context)
    set((state) => ({
      validation: { context, result },
      previewFilter: "all",
      deselectedIndices: new Set<number>(),
      requestedStep:
        !result.error && result.rows.length > 0 ? 3 : state.requestedStep,
    }))
  },

  setPreviewFilter: (filter) => set({ previewFilter: filter }),

  setConfirmCurrencyMismatch: (confirmed) =>
    set({ confirmCurrencyMismatch: confirmed }),

  toggleRowSelection: (index, checked) =>
    set((state) => {
      const next = new Set(state.deselectedIndices)
      if (checked) {
        next.delete(index)
      } else {
        next.add(index)
      }
      return { deselectedIndices: next }
    }),

  toggleAllVisibleValid: (indices, checked) =>
    set((state) => {
      const next = new Set(state.deselectedIndices)
      for (const index of indices) {
        if (checked) {
          next.delete(index)
        } else {
          next.add(index)
        }
      }
      return { deselectedIndices: next }
    }),

  bumpInputRevision: () =>
    set((state) => ({ inputRevision: state.inputRevision + 1 })),

  onImportSuccess: () =>
    set({
      rawJson: "",
      uploadedFileName: "",
      validation: null,
      previewFilter: "all",
      deselectedIndices: new Set<number>(),
    }),

  startOver: () =>
    set((state) => ({
      inputRevision: state.inputRevision + 1,
      uploadedFileName: "",
      customInstructions: "",
      hasCopiedPrompt: false,
      confirmCurrencyMismatch: false,
      isReadingFile: false,
      rawJson: "",
      fileError: "",
      validation: null,
      previewFilter: "all",
      deselectedIndices: new Set<number>(),
      requestedStep: 1,
    })),
}))
