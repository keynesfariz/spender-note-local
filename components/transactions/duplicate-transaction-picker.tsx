import {
  ProvisionalBadge,
  TransactionAccountSelect,
} from "./transaction-account-select"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { useNumberFormat } from "@/hooks/use-number-format"
import { isProvisionalAccount } from "@/lib/account-options"
import {
  type AccountOption,
  type TransactionListItem,
} from "@/lib/api/types.generated"
import { formatMinorCurrency, formatUtcInTimezone } from "@/lib/format"
import { type NumberFormatConfig } from "@/lib/number-format"
import { UNASSIGNED_ACCOUNT } from "@/lib/transaction-draft"
import { cn } from "@/lib/utils"

function sourceBadgeLabel(tx: TransactionListItem): string {
  if (tx.sourceCount === 0) return "Manual"
  return `${tx.sourceCount} ${tx.sourceCount === 1 ? "email" : "emails"}`
}

function accountBadgeLabel(tx: TransactionListItem): string {
  return tx.account_name ?? "Unassigned"
}

function DuplicateTransactionRow({
  tx,
  accounts,
  selected,
  timezone,
  numberFormat,
  onSelect,
}: {
  tx: TransactionListItem
  accounts: readonly AccountOption[]
  selected: boolean
  timezone: string | null | undefined
  numberFormat: NumberFormatConfig
  onSelect: (id: string) => void
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition-colors",
        selected
          ? "border-primary bg-primary/5 ring-1 ring-primary"
          : "hover:bg-muted/50"
      )}
    >
      <input
        type="radio"
        name="keep-transaction"
        value={tx.id}
        checked={selected}
        onChange={() => onSelect(tx.id)}
        className="mt-1 size-4 accent-primary"
      />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="truncate font-medium">{tx.remark}</span>
          <span className="font-medium tabular-nums">
            {formatMinorCurrency(tx.amount_minor, tx.currency, numberFormat)}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <Badge variant="secondary">{tx.category}</Badge>
          <Badge variant="outline">{sourceBadgeLabel(tx)}</Badge>
          <Badge variant="outline">{accountBadgeLabel(tx)}</Badge>
          {isProvisionalAccount(accounts, tx.account_id) ? (
            <ProvisionalBadge />
          ) : null}
          <span>{formatUtcInTimezone(tx.occurred_at_utc, timezone)}</span>
        </div>
        {tx.note ? (
          <p className="text-xs text-muted-foreground">Note: {tx.note}</p>
        ) : null}
      </div>
    </label>
  )
}

function DuplicateTransactionPicker({
  transactions,
  accounts,
  keepId,
  setKeepId,
  timezone,
}: {
  transactions: TransactionListItem[]
  accounts: readonly AccountOption[]
  keepId: string
  setKeepId: (id: string) => void
  timezone: string | null | undefined
}) {
  const numberFormat = useNumberFormat()

  return (
    <div
      role="radiogroup"
      aria-label="Choose transaction to keep"
      className="space-y-2"
    >
      {transactions.map((tx) => (
        <DuplicateTransactionRow
          key={tx.id}
          tx={tx}
          accounts={accounts}
          selected={keepId === tx.id}
          timezone={timezone}
          numberFormat={numberFormat}
          onSelect={setKeepId}
        />
      ))}
    </div>
  )
}

function AccountMismatchBanner() {
  return (
    <Alert>
      <AlertDescription>
        These transactions are on different accounts. Choose which transaction
        to keep and confirm the surviving account below.
      </AlertDescription>
    </Alert>
  )
}

function DuplicateAccountField({
  accounts,
  value,
  onValueChange,
  keepChosen,
}: {
  accounts: AccountOption[]
  value: string
  onValueChange: (value: string) => void
  keepChosen: boolean
}) {
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium">Account</span>
      <TransactionAccountSelect
        accounts={accounts}
        value={value}
        onValueChange={onValueChange}
        unassigned={{ value: UNASSIGNED_ACCOUNT, label: "Unassigned" }}
        disabled={!keepChosen}
        ariaLabel="Surviving account"
        placeholder={
          keepChosen
            ? "Choose an account"
            : "Select a transaction to keep first"
        }
      />
      {!keepChosen ? (
        <p className="text-xs text-muted-foreground">
          Select a transaction to keep first
        </p>
      ) : null}
    </div>
  )
}

export function DuplicateMergeSection({
  transactions,
  accounts,
  keepId,
  setKeepId,
  survivingAccountValue,
  setSurvivingAccountValue,
  accountsDiffer,
  timezone,
}: {
  transactions: TransactionListItem[]
  accounts: AccountOption[]
  keepId: string
  setKeepId: (id: string) => void
  survivingAccountValue: string
  setSurvivingAccountValue: (value: string) => void
  accountsDiffer: boolean
  timezone: string | null | undefined
}) {
  return (
    <div className="space-y-4 pt-4">
      {accountsDiffer ? <AccountMismatchBanner /> : null}
      <DuplicateTransactionPicker
        transactions={transactions}
        accounts={accounts}
        keepId={keepId}
        setKeepId={setKeepId}
        timezone={timezone}
      />
      <DuplicateAccountField
        accounts={accounts}
        value={survivingAccountValue}
        onValueChange={setSurvivingAccountValue}
        keepChosen={Boolean(keepId)}
      />
    </div>
  )
}
