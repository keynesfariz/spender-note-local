import { type TransferMutationItem } from "@/lib/api/transactions"
import type {
  AccountSummary,
  TransactionListItem,
} from "@/lib/api/types.generated"
import {
  dateTimeInputToUtcIso,
  getTodayDateString,
  utcToDateInputValue,
  utcToTimeInputValue,
} from "@/lib/format"
import {
  minorToFormattedInput,
  parseFormattedAmountToMinor,
  type NumberFormatConfig,
} from "@/lib/number-format"

export type TransferTarget = {
  title?: string
  transaction?: TransactionListItem
  emailIds?: string[]
  skippedEmailId?: string
  amountMinor?: number
  currency?: string
  occurredAtUtc?: string
  cardPayment?: boolean
}

type LocalDateTime = {
  date: string
  time: string
}

export type Draft = {
  requestId: string
  mode: "record" | "match"
  from: string
  to: string
  amount: string
  received: string
  dateTime: LocalDateTime
  sourcePosted: LocalDateTime
  destinationPosted: LocalDateTime
  note: string
  matchId: string
}

function localInput(
  instant: string | null | undefined,
  timezone?: string | null
): LocalDateTime {
  if (!instant) return { date: "", time: "" }
  const date = utcToDateInputValue(instant, timezone)
  const time = utcToTimeInputValue(instant, timezone, true)
  return date && time ? { date, time } : { date: "", time: "" }
}

function toUtc(
  value: LocalDateTime,
  original: string | null | undefined,
  timezone?: string | null
) {
  if (original) {
    const loaded = localInput(original, timezone)
    if (loaded.date === value.date && loaded.time === value.time)
      return original
  }
  return dateTimeInputToUtcIso(value.date, value.time, timezone)
}

function formatMinorOrEmpty(
  amount: number | null | undefined,
  currency: string | null | undefined,
  numberFormat: NumberFormatConfig,
  allowZero = false
): string {
  if (amount == null || !currency) return ""
  if (!allowZero && amount === 0) return ""
  return minorToFormattedInput(amount, currency, numberFormat)
}

function initialDateTime(
  instant: string | null | undefined,
  timezone?: string | null
): LocalDateTime {
  const original = localInput(instant, timezone)
  return original.date
    ? original
    : { date: getTodayDateString(timezone), time: "00:00" }
}

export function initialDraft(
  target: TransferTarget,
  timezone: string | null | undefined,
  numberFormat: NumberFormatConfig
): Draft {
  const tx = target.transaction
  const base: Draft = {
    requestId: crypto.randomUUID(),
    mode: "record",
    from: "",
    to: "",
    amount: formatMinorOrEmpty(
      target.amountMinor,
      target.currency,
      numberFormat
    ),
    received: "",
    dateTime: initialDateTime(target.occurredAtUtc, timezone),
    sourcePosted: { date: "", time: "" },
    destinationPosted: { date: "", time: "" },
    note: "",
    matchId: "",
  }
  if (!tx) return base

  return {
    ...base,
    from: tx.account_id ?? "",
    to: tx.destination_account_id ?? "",
    amount: formatMinorOrEmpty(
      tx.amount_minor ?? target.amountMinor,
      tx.currency ?? target.currency,
      numberFormat
    ),
    received: formatMinorOrEmpty(
      tx.destination_amount_minor,
      tx.destination_currency,
      numberFormat,
      true
    ),
    dateTime: initialDateTime(tx.occurred_at_utc, timezone),
    sourcePosted: localInput(tx.source_posted_at_utc, timezone),
    destinationPosted: localInput(tx.destination_posted_at_utc, timezone),
    note: tx.note ?? "",
  }
}

function optionalPostingUtc(
  value: LocalDateTime,
  original: string | null | undefined,
  timezone?: string | null
) {
  return value.date || value.time ? toUtc(value, original, timezone) : undefined
}

function resolveTransferAccounts(
  accounts: AccountSummary[] | undefined,
  fromId: string,
  toId: string
): { from: AccountSummary; to: AccountSummary } {
  const from = accounts?.find((account) => account.id === fromId)
  const to = accounts?.find((account) => account.id === toId)
  if (!from || !to || from.id === to.id) {
    throw new Error("Choose two different accounts.")
  }
  return { from, to }
}

function buildPostingFields(
  draft: Draft,
  tx: TransactionListItem | undefined,
  timezone?: string | null
) {
  return {
    source_posted_at_utc: optionalPostingUtc(
      draft.sourcePosted,
      tx?.source_posted_at_utc,
      timezone
    ),
    destination_posted_at_utc: optionalPostingUtc(
      draft.destinationPosted,
      tx?.destination_posted_at_utc,
      timezone
    ),
  }
}

function buildCommonTransferFields(
  target: TransferTarget,
  emailIds: string[] | undefined,
  hasEmails: boolean
) {
  return {
    email_ids: emailIds,
    expected_transaction_id: hasEmails ? target.transaction?.id : undefined,
    card_payment: target.cardPayment || undefined,
  }
}

function parseTransferAmounts(
  draft: Draft,
  from: AccountSummary,
  to: AccountSummary,
  numberFormat: NumberFormatConfig
): { amount: number; destinationAmount: number } {
  const amount = parseFormattedAmountToMinor(
    draft.amount,
    from.currency,
    numberFormat,
    { requirePositive: true }
  )
  const destinationAmount =
    from.currency === to.currency
      ? amount
      : parseFormattedAmountToMinor(draft.received, to.currency, numberFormat, {
          requirePositive: true,
        })
  return { amount, destinationAmount }
}

function resolveTransferIdentity(
  tx: TransactionListItem | undefined,
  editing: boolean,
  hasEmails: boolean,
  requestId: string
): { id: string | undefined; requestId: string | undefined } {
  const id = editing && tx ? tx.id : undefined
  return { id, requestId: id || hasEmails ? undefined : requestId }
}

function buildRecordTransferItem(
  target: TransferTarget,
  draft: Draft,
  accounts: AccountSummary[] | undefined,
  editing: boolean,
  hasEmails: boolean,
  common: Pick<
    TransferMutationItem,
    "email_ids" | "expected_transaction_id" | "card_payment"
  >,
  timezone: string | null | undefined,
  numberFormat: NumberFormatConfig
): TransferMutationItem {
  const tx = target.transaction
  const { from, to } = resolveTransferAccounts(accounts, draft.from, draft.to)
  const { amount, destinationAmount } = parseTransferAmounts(
    draft,
    from,
    to,
    numberFormat
  )
  const originalOccurredAt = tx ? tx.occurred_at_utc : target.occurredAtUtc
  const { id, requestId } = resolveTransferIdentity(
    tx,
    editing,
    hasEmails,
    draft.requestId
  )

  return {
    ...common,
    action: "record",
    id,
    request_id: requestId,
    account_id: from.id,
    destination_account_id: to.id,
    amount_minor: amount,
    destination_amount_minor: destinationAmount,
    occurred_at_utc: toUtc(draft.dateTime, originalOccurredAt, timezone),
    ...buildPostingFields(draft, tx, timezone),
    note: draft.note.trim() || null,
  }
}

export function buildTransferItem(
  target: TransferTarget,
  draft: Draft,
  accounts: AccountSummary[] | undefined,
  emailIds: string[] | undefined,
  timezone: string | null | undefined,
  numberFormat: NumberFormatConfig
): TransferMutationItem {
  const tx = target.transaction
  const editing = tx?.kind === "transfer"
  const hasEmails = Boolean(emailIds?.length)
  if (tx && !editing && !hasEmails) {
    throw new Error("This transaction has no attached email.")
  }
  const common = buildCommonTransferFields(target, emailIds, hasEmails)
  if (draft.mode === "match") {
    if (!draft.matchId) throw new Error("Select the transfer to match.")
    return {
      ...common,
      action: "match",
      match_transaction_id: draft.matchId,
    }
  }
  return buildRecordTransferItem(
    target,
    draft,
    accounts,
    editing,
    hasEmails,
    common,
    timezone,
    numberFormat
  )
}
