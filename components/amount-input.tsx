"use client"

import { cn } from "cn"
import {
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type ComponentProps,
  type KeyboardEvent,
  type Ref,
} from "react"

import { Input } from "@/components/ui/input"
import { useNumberFormat } from "@/hooks/use-number-format"
import {
  applySeparatorAwareDelete,
  formatLiveAmountEdit,
  parseSmartPastedAmount,
  type NumberFormatConfig,
} from "@/lib/number-format"

type AmountInputProps = Omit<
  ComponentProps<typeof Input>,
  "type" | "inputMode" | "value" | "onChange"
> & {
  value: string
  onValueChange: (value: string) => void
  currency: string
  allowNegative?: boolean
}

function assignRef(
  ref: Ref<HTMLInputElement> | undefined,
  node: HTMLInputElement | null
) {
  if (typeof ref === "function") {
    ref(node)
  } else if (ref) {
    ref.current = node
  }
}

function resolveDeleteDirection(
  key: string
): "backward" | "forward" | null {
  if (key === "Backspace") return "backward"
  if (key === "Delete") return "forward"
  return null
}

function getCollapsedDeleteRequest(
  event: KeyboardEvent<HTMLInputElement>
): { caret: number; direction: "backward" | "forward" } | null {
  const direction = resolveDeleteDirection(event.key)
  if (!direction) return null
  const start = event.currentTarget.selectionStart
  if (start === null || start !== event.currentTarget.selectionEnd) return null
  return { caret: start, direction }
}

function getSelectionRange(input: HTMLInputElement, fallback: number) {
  return {
    start: input.selectionStart ?? fallback,
    end: input.selectionEnd ?? fallback,
  }
}

function isPartialSelection(
  valueLength: number,
  start: number,
  end: number
): boolean {
  return valueLength > 0 && !(start === 0 && end === valueLength)
}

function resolvePastedEdit(
  value: string,
  pasted: string,
  selection: { start: number; end: number },
  options: {
    currency: string
    config: NumberFormatConfig
    allowNegative: boolean
  }
): { value: string; caret: number } | null {
  const trimmed = pasted.trim()
  const partial = isPartialSelection(value.length, selection.start, selection.end)
  if (partial && /^\d+$/.test(trimmed)) {
    const raw =
      value.slice(0, selection.start) + trimmed + value.slice(selection.end)
    return formatLiveAmountEdit(raw, selection.start + trimmed.length, options)
  }
  const parsed = parseSmartPastedAmount(pasted, options.currency, options)
  return parsed === null ? null : { value: parsed, caret: parsed.length }
}

function computeSeparatorDelete(
  event: KeyboardEvent<HTMLInputElement>,
  value: string,
  options: {
    currency: string
    config: NumberFormatConfig
    allowNegative: boolean
  }
): { value: string; caret: number } | null {
  const req = getCollapsedDeleteRequest(event)
  if (!req) return null
  return applySeparatorAwareDelete(
    value,
    req.caret,
    req.direction,
    options.config.thousandSeparator,
    options
  )
}

export function AmountInput({
  value,
  onValueChange,
  currency,
  allowNegative = false,
  className,
  onKeyDown,
  onPaste,
  ref,
  ...props
}: AmountInputProps) {
  const numberFormat = useNumberFormat()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const pendingCaretRef = useRef<number | null>(null)
  const [, setCaretTick] = useState(0)

  useLayoutEffect(() => {
    const caret = pendingCaretRef.current
    if (caret === null) return
    pendingCaretRef.current = null
    inputRef.current?.setSelectionRange(caret, caret)
  })

  function commitEdit(nextValue: string, nextCaret: number) {
    pendingCaretRef.current = nextCaret
    if (nextValue === value) {
      setCaretTick((n) => n + 1)
      return
    }
    onValueChange(nextValue)
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const raw = event.target.value
    const rawCaret = event.target.selectionStart ?? raw.length
    const next = formatLiveAmountEdit(raw, rawCaret, {
      currency,
      config: numberFormat,
      allowNegative,
    })
    commitEdit(next.value, next.caret)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (onKeyDown) onKeyDown(event)
    if (event.defaultPrevented) return
    const next = computeSeparatorDelete(event, value, {
      currency,
      config: numberFormat,
      allowNegative,
    })
    if (!next) return
    event.preventDefault()
    commitEdit(next.value, next.caret)
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    if (onPaste) onPaste(event)
    if (event.defaultPrevented) return
    event.preventDefault()
    const selection = getSelectionRange(event.currentTarget, value.length)
    const pasted = event.clipboardData.getData("text")
    const next = resolvePastedEdit(value, pasted, selection, {
      currency,
      config: numberFormat,
      allowNegative,
    })
    if (next) commitEdit(next.value, next.caret)
  }

  return (
    <Input
      {...props}
      ref={(node) => {
        inputRef.current = node
        assignRef(ref, node)
      }}
      type="text"
      inputMode="decimal"
      className={cn("tabular-nums", className)}
      value={value}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
    />
  )
}
