"use client"

import { FieldError } from "@/components/ui/field"
import type { AccountFormError } from "@/lib/account-form"

export function getInvalidFieldProps(
  formError: AccountFormError | null,
  fieldId: string
) {
  if (formError?.fieldId !== fieldId) return undefined
  return {
    "aria-invalid": true as const,
    "aria-describedby": `${fieldId}-error`,
  }
}

export function AccountFieldError({
  formError,
  fieldId,
}: {
  formError: AccountFormError | null
  fieldId: string
}) {
  if (formError?.fieldId !== fieldId) return null
  return <FieldError id={`${fieldId}-error`}>{formError.message}</FieldError>
}
