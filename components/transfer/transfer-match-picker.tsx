import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { PaginationControls } from "@/components/pagination-controls"
import { useNumberFormat } from "@/hooks/use-number-format"
import {
  TRANSACTIONS_PAGE_SIZE,
  transactionsQuery,
} from "@/lib/api/transactions"
import { skippedEmailBodyQuery } from "@/lib/api/triage"
import { formatMinorCurrency, formatUtcInTimezone } from "@/lib/format"
import { type NumberFormatConfig } from "@/lib/number-format"

export function SkippedPaymentEvidence({ emailId }: { emailId: string }) {
  const [showEvidence, setShowEvidence] = useState(false)
  const evidence = useQuery(skippedEmailBodyQuery(emailId, showEvidence))

  return (
    <details onToggle={(event) => setShowEvidence(event.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-medium">
        Read source email
      </summary>
      {evidence.isPending && showEvidence && (
        <p role="status" className="mt-2 text-sm">
          Loading email…
        </p>
      )}
      {evidence.isError && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {evidence.error.message}
        </p>
      )}
      {evidence.data && (
        <div className="mt-2 max-h-56 overflow-auto rounded-md border bg-muted/30 p-3 text-sm wrap-break-word whitespace-pre-wrap">
          {evidence.data.cleanedText || "No email body available."}
        </div>
      )}
    </details>
  )
}

interface TransferCandidateItem {
  id: string
  account_name: string | null
  destination_account_name: string | null
  amount_minor: number
  currency: string
  destination_amount_minor: number | null
  destination_currency: string | null
  occurred_at_utc: string
  source_posted_at_utc: string | null
  destination_posted_at_utc: string | null
}

function TransferMatchCandidate({
  item,
  name,
  checked,
  timezone,
  numberFormat,
  onSelect,
}: {
  item: TransferCandidateItem
  name: string
  checked: boolean
  timezone?: string | null
  numberFormat: NumberFormatConfig
  onSelect: () => void
}) {
  const hasDestinationAmount =
    item.destination_amount_minor != null && item.destination_currency
  const sourceTime = formatUtcInTimezone(
    item.source_posted_at_utc ?? item.occurred_at_utc,
    timezone
  )
  const destinationTime = formatUtcInTimezone(
    item.destination_posted_at_utc ?? item.occurred_at_utc,
    timezone
  )

  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm">
      <input
        type="radio"
        name={name}
        value={item.id}
        checked={checked}
        onChange={onSelect}
        className="mt-1"
      />
      <span>
        <span className="block font-medium">
          {item.account_name} → {item.destination_account_name}
        </span>
        {formatMinorCurrency(item.amount_minor, item.currency, numberFormat)}
        {hasDestinationAmount && (
          <>
            {" "}
            →{" "}
            {formatMinorCurrency(
              item.destination_amount_minor!,
              item.destination_currency!,
              numberFormat
            )}
          </>
        )}
        <span className="block text-xs text-muted-foreground">
          {sourceTime}
          {" → "}
          {destinationTime}
        </span>
      </span>
    </label>
  )
}

function TransferMatchList({
  isPending,
  errorMessage,
  candidates,
  name,
  matchId,
  timezone,
  numberFormat,
  onMatchChange,
}: {
  isPending: boolean
  errorMessage: string | undefined
  candidates: TransferCandidateItem[]
  name: string
  matchId: string
  timezone?: string | null
  numberFormat: NumberFormatConfig
  onMatchChange: (id: string) => void
}) {
  if (isPending) {
    return (
      <p role="status" className="text-sm">
        Loading transfers…
      </p>
    )
  }

  if (errorMessage) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {errorMessage}
      </p>
    )
  }

  if (candidates.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No eligible transfers on this page.
      </p>
    )
  }

  return (
    <>
      {candidates.map((item) => (
        <TransferMatchCandidate
          key={item.id}
          item={item}
          name={name}
          checked={matchId === item.id}
          timezone={timezone}
          numberFormat={numberFormat}
          onSelect={() => onMatchChange(item.id)}
        />
      ))}
    </>
  )
}

function computeTotalPages(totalCount?: number, pageSize?: number): number {
  const size = pageSize || TRANSACTIONS_PAGE_SIZE
  return Math.max(1, Math.ceil((totalCount ?? 0) / size))
}

function buildTransferMatchQuery(
  cardPayment: boolean | undefined,
  page: number
) {
  return transactionsQuery({
    kind: "transfer",
    ledgerRange: "all",
    destinationAccountType: cardPayment ? "credit_card" : undefined,
    page,
  })
}

function ActiveTransferMatchPicker({
  cardPayment,
  matchId,
  name,
  onMatchChange,
  timezone,
}: {
  cardPayment?: boolean
  matchId: string
  name: string
  onMatchChange: (id: string) => void
  timezone?: string | null
}) {
  const [matchPage, setMatchPage] = useState(1)
  const matches = useQuery(buildTransferMatchQuery(cardPayment, matchPage))
  const numberFormat = useNumberFormat()
  const data = matches.data
  const candidates = data?.items ?? []

  return (
    <div className="space-y-3">
      <TransferMatchList
        isPending={matches.isPending}
        errorMessage={matches.error?.message}
        candidates={candidates}
        name={name}
        matchId={matchId}
        timezone={timezone}
        numberFormat={numberFormat}
        onMatchChange={onMatchChange}
      />
      <div className="flex flex-wrap items-center gap-2">
        <PaginationControls
          page={matchPage}
          totalPages={computeTotalPages(data?.totalCount, data?.pageSize)}
          isLoading={matches.isFetching}
          onPageChange={setMatchPage}
        />
      </div>
    </div>
  )
}

export function TransferMatchPicker({
  active,
  cardPayment,
  matchId,
  name,
  onMatchChange,
  timezone,
}: {
  active: boolean
  cardPayment?: boolean
  matchId: string
  name: string
  onMatchChange: (id: string) => void
  timezone?: string | null
}) {
  if (!active) return null

  return (
    <ActiveTransferMatchPicker
      cardPayment={cardPayment}
      matchId={matchId}
      name={name}
      onMatchChange={onMatchChange}
      timezone={timezone}
    />
  )
}
