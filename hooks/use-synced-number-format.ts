"use client"

import { useCallback, useState } from "react"

import type { NumberFormatConfig } from "@/lib/number-format"

export function useSyncedNumberFormat(
  numberFormat: NumberFormatConfig,
  isDirty: boolean,
  onSync: (format: NumberFormatConfig) => void
) {
  const [syncedFormat, setSyncedFormat] = useState(numberFormat)

  if (syncedFormat !== numberFormat) {
    setSyncedFormat(numberFormat)
    if (!isDirty) onSync(numberFormat)
  }

  return useCallback(() => {
    setSyncedFormat(numberFormat)
  }, [numberFormat])
}
