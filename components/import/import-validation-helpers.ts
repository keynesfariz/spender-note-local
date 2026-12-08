import type { ParseManualImportResult } from "@/lib/manual-import"
import type { ManualImportParseContext } from "@/stores/manual-import-store"

interface ValidationState {
  currentResult: ParseManualImportResult | null
  canPreview: boolean
  canValidate: boolean
}

function hasPreviewableRows(result: ParseManualImportResult | null): boolean {
  return Boolean(result && !result.error && result.rows.length > 0)
}

export function deriveValidationState(params: {
  validation: {
    context: ManualImportParseContext
    result: ParseManualImportResult
  } | null
  validationContext: ManualImportParseContext | null
  isReadingFile: boolean
  rawJson: string
}): ValidationState {
  const { validation, validationContext, isReadingFile, rawJson } = params
  const currentResult =
    validation?.context === validationContext ? validation.result : null
  const canPreview = !isReadingFile && hasPreviewableRows(currentResult)
  const canValidate = Boolean(
    !isReadingFile && validationContext && rawJson.trim()
  )
  return { currentResult, canPreview, canValidate }
}

export function openOrValidatePreview(params: {
  hasReceipt: boolean
  canPreview: boolean
  currentResult: ParseManualImportResult | null
  rawJson: string
  validationContext: ManualImportParseContext | null
  setStep: (step: 1 | 2 | 3) => void
  validateAndPreview: (
    rawJson: string,
    context: ManualImportParseContext | null
  ) => void
}) {
  if (params.hasReceipt || params.canPreview) {
    params.setStep(3)
    return
  }
  if (!params.currentResult) {
    params.validateAndPreview(params.rawJson, params.validationContext)
  }
}
