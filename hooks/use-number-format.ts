"use client"

import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"

import { localeQuery } from "@/lib/api/settings"
import {
  DEFAULT_NUMBER_FORMAT,
  type NumberFormatConfig,
} from "@/lib/number-format"

export function useNumberFormat(): NumberFormatConfig {
  const { data } = useQuery(localeQuery())
  const thousandSeparator = data
    ? data.thousand_separator
    : DEFAULT_NUMBER_FORMAT.thousandSeparator
  const decimalSeparator = data
    ? data.decimal_separator
    : DEFAULT_NUMBER_FORMAT.decimalSeparator

  return useMemo(
    () => ({ thousandSeparator, decimalSeparator }),
    [thousandSeparator, decimalSeparator]
  )
}
