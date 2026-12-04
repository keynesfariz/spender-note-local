"use client"

import { useCallback, useEffect, useRef, useState } from "react"

export function useTemporaryMessage<T = string>(defaultDurationMs = 3500) {
  const [message, setMessage] = useState<T | null>(null)
  const timerRef = useRef<number | null>(null)

  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setMessage(null)
  }, [])

  const show = useCallback(
    (next: T, durationMs: number | null = defaultDurationMs) => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      setMessage(next)
      if (durationMs !== null && durationMs > 0) {
        timerRef.current = window.setTimeout(() => {
          setMessage(null)
          timerRef.current = null
        }, durationMs)
      }
    },
    [defaultDurationMs]
  )

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [])

  return { message, show, clear }
}

export const useToastTimer = useTemporaryMessage
