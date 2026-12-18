"use client"

import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"

import { localeQuery } from "@/lib/api/settings"
import {
  toNumberFormatConfig,
  type NumberFormatConfig,
} from "@/lib/number-format"

export function useNumberFormat(): NumberFormatConfig {
  const { data } = useQuery(localeQuery())
  const { thousandSeparator, decimalSeparator } = toNumberFormatConfig(data)

  return useMemo(
    () => ({ thousandSeparator, decimalSeparator }),
    [thousandSeparator, decimalSeparator]
  )
}
