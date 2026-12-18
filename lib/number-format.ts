import currencyExponents from "../internal/money/currency-exponents.json"
import type { DecimalSeparator, ThousandSeparator } from "./api/types.generated"

const CURRENCY_EXPONENTS: Readonly<Record<string, number>> = currencyExponents

export type NumberFormatConfig = {
  thousandSeparator: ThousandSeparator
  decimalSeparator: DecimalSeparator
}

export const DEFAULT_NUMBER_FORMAT: NumberFormatConfig = {
  thousandSeparator: ",",
  decimalSeparator: ".",
}

export function toNumberFormatConfig(
  view?: {
    thousand_separator?: ThousandSeparator | null
    decimal_separator?: DecimalSeparator | null
  } | null
): NumberFormatConfig {
  return {
    thousandSeparator:
      view?.thousand_separator ?? DEFAULT_NUMBER_FORMAT.thousandSeparator,
    decimalSeparator:
      view?.decimal_separator ?? DEFAULT_NUMBER_FORMAT.decimalSeparator,
  }
}

function getCurrencyExponent(code: string): number {
  return getCurrencyExponentNormalized(code.trim().toUpperCase())
}

export function getCurrencyExponentNormalized(normalizedCode: string): number {
  if (Object.hasOwn(CURRENCY_EXPONENTS, normalizedCode)) {
    return CURRENCY_EXPONENTS[normalizedCode]
  }
  return currencyExponents.DEFAULT
}

export function applySeparatorsToParts(
  parts: readonly Intl.NumberFormatPart[],
  config: NumberFormatConfig
): string {
  const mapPart = (part: Intl.NumberFormatPart): string => {
    if (part.type === "group") return config.thousandSeparator
    if (part.type === "decimal") return config.decimalSeparator
    return part.value
  }
  return parts.map(mapPart).join("")
}

function swapSeparator<Value extends string>(current: Value): Value {
  return (current === "." ? "," : ".") as Value
}

export function resolveSeparatorSelection(
  current: NumberFormatConfig,
  field: "thousand" | "decimal",
  nextValue: ThousandSeparator | DecimalSeparator
): {
  next: NumberFormatConfig
  swappedField: "thousand" | "decimal" | null
} {
  if (field === "thousand") {
    const thousandSeparator = nextValue as ThousandSeparator
    if (thousandSeparator === current.decimalSeparator) {
      return {
        next: {
          thousandSeparator,
          decimalSeparator: swapSeparator(current.decimalSeparator),
        },
        swappedField: "decimal",
      }
    }
    return { next: { ...current, thousandSeparator }, swappedField: null }
  }
  const decimalSeparator = nextValue as DecimalSeparator
  if (decimalSeparator === current.thousandSeparator) {
    return {
      next: {
        thousandSeparator: swapSeparator(current.thousandSeparator),
        decimalSeparator,
      },
      swappedField: "thousand",
    }
  }
  return { next: { ...current, decimalSeparator }, swappedField: null }
}

function groupWholeDigits(
  whole: string,
  thousandSep: ThousandSeparator
): string {
  if (!thousandSep) return whole
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, thousandSep)
}

function formatGroupedDecimal(
  negative: boolean,
  whole: string,
  frac: string,
  hasDecimal: boolean,
  config: NumberFormatConfig
): string {
  const sign = negative ? "-" : ""
  const grouped = groupWholeDigits(whole, config.thousandSeparator)
  const suffix = hasDecimal ? `${config.decimalSeparator}${frac}` : ""
  return `${sign}${grouped}${suffix}`
}

export function minorToFormattedInput(
  amountMinor: number,
  currency: string,
  config: NumberFormatConfig = DEFAULT_NUMBER_FORMAT
): string {
  const exponent = getCurrencyExponent(currency)
  const negative = amountMinor < 0
  const digits = Math.abs(amountMinor)
    .toString()
    .padStart(exponent + 1, "0")
  const split = digits.length - exponent
  const whole = digits.slice(0, split)
  const frac = digits.slice(split)
  return formatGroupedDecimal(negative, whole, frac, exponent > 0, config)
}

type SanitizeState = {
  negative: boolean
  whole: string
  frac: string
  hasDecimal: boolean
  sigBeforeCaret: number
}

function isDigitChar(ch: string): boolean {
  return ch >= "0" && ch <= "9"
}

function pushDigit(
  state: SanitizeState,
  ch: string,
  exponent: number
): boolean {
  if (state.hasDecimal) {
    if (state.frac.length >= exponent) return false
    state.frac += ch
    return true
  }
  state.whole += ch
  return true
}

function acceptDecimal(state: SanitizeState, exponent: number): boolean {
  if (exponent <= 0 || state.hasDecimal) return false
  state.hasDecimal = true
  return true
}

function acceptSign(state: SanitizeState, allowNegative: boolean): boolean {
  if (!allowNegative || state.negative) return false
  if (state.whole.length > 0 || state.hasDecimal) return false
  state.negative = true
  return true
}

function processRawChar(
  state: SanitizeState,
  ch: string,
  opts: {
    decimalSep: DecimalSeparator
    exponent: number
    allowNegative: boolean
  }
): boolean {
  if (isDigitChar(ch)) return pushDigit(state, ch, opts.exponent)
  if (ch === opts.decimalSep) return acceptDecimal(state, opts.exponent)
  if (ch === "-") return acceptSign(state, opts.allowNegative)
  return false
}

function normalizeLeadingDecimal(state: SanitizeState): void {
  if (state.hasDecimal && state.whole.length === 0) {
    state.whole = "0"
    state.sigBeforeCaret += 1
  }
}

function mapSignificantOffsetToCaret(
  formatted: string,
  sigTarget: number,
  thousandSep: ThousandSeparator
): number {
  let seen = 0
  for (let i = 0; i < formatted.length; i++) {
    if (seen >= sigTarget) return i
    if (formatted[i] !== thousandSep) {
      seen += 1
    }
  }
  return formatted.length
}

export function formatLiveAmountEdit(
  rawValue: string,
  rawCaret: number,
  options: {
    currency: string
    config: NumberFormatConfig
    allowNegative?: boolean
  }
): { value: string; caret: number } {
  const exponent = getCurrencyExponent(options.currency)
  const allowNegative = options.allowNegative ?? false
  const state: SanitizeState = {
    negative: false,
    whole: "",
    frac: "",
    hasDecimal: false,
    sigBeforeCaret: 0,
  }
  const charOpts = {
    decimalSep: options.config.decimalSeparator,
    exponent,
    allowNegative,
  }
  for (let i = 0; i < rawValue.length; i++) {
    const accepted = processRawChar(state, rawValue[i], charOpts)
    if (accepted && i < rawCaret) {
      state.sigBeforeCaret += 1
    }
  }
  normalizeLeadingDecimal(state)
  const value = formatGroupedDecimal(
    state.negative,
    state.whole,
    state.frac,
    state.hasDecimal,
    options.config
  )
  const caret = mapSignificantOffsetToCaret(
    value,
    state.sigBeforeCaret,
    options.config.thousandSeparator
  )
  return { value, caret }
}

export function applySeparatorAwareDelete(
  value: string,
  caret: number,
  direction: "backward" | "forward",
  options: {
    currency: string
    config: NumberFormatConfig
    allowNegative?: boolean
  }
): { value: string; caret: number } | null {
  const thousandSeparator = options.config.thousandSeparator
  if (!thousandSeparator) return null
  if (direction === "backward") {
    if (caret < 2 || value[caret - 1] !== thousandSeparator) return null
    const nextRaw = value.slice(0, caret - 2) + value.slice(caret - 1)
    return formatLiveAmountEdit(nextRaw, caret - 2, options)
  }
  if (caret >= value.length - 1 || value[caret] !== thousandSeparator) {
    return null
  }
  const nextRaw = value.slice(0, caret + 1) + value.slice(caret + 2)
  return formatLiveAmountEdit(nextRaw, caret, options)
}

function normalizeAmountChars(raw: string): string {
  return raw.replace(/[\u00A0\u202F]/g, " ").replace(/[\u2018\u2019]/g, "'")
}

export function stripCurrencyAffixes(raw: string): string {
  return normalizeAmountChars(raw.trim())
    .replace(/^(?:[A-Za-z]{1,4}|\p{Sc})\s*/u, "")
    .replace(/\s*(?:[A-Za-z]{2,4}|\p{Sc})$/u, "")
    .trim()
}

function extractSignAndStripAffixes(raw: string): {
  negative: boolean
  unsigned: string
} {
  const trimmed = normalizeAmountChars(raw.trim())
  const leadingNeg = trimmed.startsWith("-")
  const afterLead = leadingNeg ? trimmed.slice(1) : trimmed
  const stripped = stripCurrencyAffixes(afterLead)
  const innerNeg = stripped.startsWith("-")
  return {
    negative: leadingNeg || innerNeg,
    unsigned: innerNeg ? stripped.slice(1).trim() : stripped,
  }
}

function normalizeSmartUnsigned(
  unsigned: string,
  exponent: number,
  config: NumberFormatConfig
): string | null {
  const noSpaceOrQuote = unsigned.replace(/[ ']/g, "")
  // A single separator can be either grouping or a fractional boundary.
  // Honor the configured decimal first so excess precision is rejected.
  const decimal = /^(\d+)([.,])(\d+)$/.exec(noSpaceOrQuote)
  if (exponent > 0 && decimal?.[2] === config.decimalSeparator) {
    return decimal[1] + "." + decimal[3]
  }
  const dotGrouped = /^(\d{1,3}(?:\.\d{3})+)(?:,(\d+))?$/.exec(noSpaceOrQuote)
  if (dotGrouped) {
    return `${dotGrouped[1].replace(/\./g, "")}${dotGrouped[2] ? `.${dotGrouped[2]}` : ""}`
  }
  const commaGrouped = /^(\d{1,3}(?:,\d{3})+)(?:\.(\d+))?$/.exec(noSpaceOrQuote)
  if (commaGrouped) {
    return `${commaGrouped[1].replace(/,/g, "")}${commaGrouped[2] ? `.${commaGrouped[2]}` : ""}`
  }
  const normalized = noSpaceOrQuote.replace(/^(\d+),(\d+)$/, "$1.$2")
  return /^\d+(?:\.\d+)?$/.test(normalized) ? normalized : null
}

function trimZeroExponentFraction(
  canonical: string,
  exponent: number
): string | null {
  if (exponent > 0) return canonical
  const cleaned = canonical.replace(/^(\d+)\.0+$/, "$1")
  return cleaned.includes(".") ? null : cleaned
}

export function parseSmartPastedAmount(
  pasted: string,
  currency: string,
  options: {
    config: NumberFormatConfig
    allowNegative?: boolean
  }
): string | null {
  const exponent = getCurrencyExponent(currency)
  const { negative, unsigned } = extractSignAndStripAffixes(pasted)
  const canonical = normalizeSmartUnsigned(unsigned, exponent, options.config)
  if (!canonical) return null
  const finalCanonical = trimZeroExponentFraction(canonical, exponent)
  if (!finalCanonical) return null
  const [whole, frac = ""] = finalCanonical.split(".")
  if (frac.length > exponent) return null
  return formatGroupedDecimal(
    negative && (options.allowNegative ?? false),
    whole,
    frac,
    frac.length > 0,
    options.config
  )
}

function stripThousandSeparator(
  input: string,
  thousandSep: ThousandSeparator
): string {
  if (!thousandSep) return input
  return normalizeAmountChars(input).replaceAll(thousandSep, "")
}

function splitUnsignedDecimal(
  unsigned: string,
  decimalSep: DecimalSeparator
): { whole: string; frac: string } {
  const parts = unsigned.split(decimalSep)
  if (parts.length > 2) {
    throw new Error("Enter a valid numeric amount.")
  }
  const [whole, frac = ""] = parts
  if (!/^\d+$/.test(whole) || (frac !== "" && !/^\d+$/.test(frac))) {
    throw new Error("Enter a valid numeric amount.")
  }
  return { whole, frac }
}

function validateFractionLength(
  frac: string,
  exponent: number,
  currency: string
): string {
  if (exponent === 0 && /^0+$/.test(frac)) return ""
  if (frac.length > exponent) {
    throw new Error(
      `${currency.toUpperCase()} supports at most ${exponent} decimal places.`
    )
  }
  return frac.padEnd(exponent, "0")
}

export function parseFormattedAmountToMinor(
  raw: string,
  currency: string,
  config: NumberFormatConfig = DEFAULT_NUMBER_FORMAT,
  options?: { requirePositive?: boolean }
): number {
  const exponent = getCurrencyExponent(currency)
  const trimmed = raw.trim()
  const negative = trimmed.startsWith("-")
  const unsignedRaw = negative ? trimmed.slice(1).trim() : trimmed
  const withoutGroup = stripThousandSeparator(
    unsignedRaw,
    config.thousandSeparator
  )
  const { whole, frac } = splitUnsignedDecimal(
    withoutGroup,
    config.decimalSeparator
  )
  const paddedFrac = validateFractionLength(frac, exponent, currency)
  const minor = Number(`${whole}${paddedFrac}`)
  if (!Number.isSafeInteger(minor)) {
    throw new Error("Amount is too large.")
  }
  const signed = negative && minor !== 0 ? -minor : minor
  if (options?.requirePositive && signed <= 0) {
    throw new Error("Amount must be greater than zero.")
  }
  return signed
}
