import { useMemo } from "react"

import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  buildSentinelItems,
  filterAccountsByCurrency,
  getFallbackAccountItem,
  groupAccountOptions,
  isProvisionalAccount,
  type AccountSelectSentinel,
} from "@/lib/account-options"
import type { AccountOption } from "@/lib/api/types.generated"

type TransactionAccountSelectProps = {
  accounts: readonly AccountOption[]
  value: string
  onValueChange: (value: string) => void
  noChange?: AccountSelectSentinel | null
  unassigned?: AccountSelectSentinel | null
  requiredCurrency?: string | null
  fallbackLabel?: string | null
  placeholder?: string
  disabled?: boolean
  ariaLabel?: string
  triggerClassName?: string
}

export function ProvisionalBadge({ className }: { className?: string }) {
  return (
    <Badge variant="outline" className={className}>
      Provisional
    </Badge>
  )
}

function AccountItemRow({
  value,
  label,
  provisional,
}: {
  value: string
  label: string
  provisional?: boolean
}) {
  return (
    <SelectItem value={value}>
      <span>{label}</span>
      {provisional ? <ProvisionalBadge className="ml-auto" /> : null}
    </SelectItem>
  )
}

function ProvisionalGroup({ accounts }: { accounts: AccountOption[] }) {
  if (accounts.length === 0) return null
  return (
    <>
      <SelectSeparator />
      <SelectGroup>
        <SelectLabel>Provisional</SelectLabel>
        {accounts.map((account) => (
          <AccountItemRow
            key={account.id}
            value={account.id}
            label={account.name}
            provisional
          />
        ))}
      </SelectGroup>
    </>
  )
}

function sentinelFromPrimitive(
  value: string | undefined,
  label: string | undefined
): AccountSelectSentinel | null {
  return value ? { value, label: label ?? "" } : null
}

function composeAccountSelectItems(
  grouped: ReturnType<typeof groupAccountOptions>,
  sentinelItems: readonly AccountSelectSentinel[],
  fallback: ReturnType<typeof getFallbackAccountItem>
) {
  const composed = [
    ...sentinelItems,
    ...[...grouped.confirmed, ...grouped.provisional].map((account) => ({
      value: account.id,
      label: account.name,
    })),
  ]
  return fallback ? [...composed, fallback] : composed
}

export function TransactionAccountSelect({
  accounts,
  value,
  onValueChange,
  noChange,
  unassigned,
  requiredCurrency,
  fallbackLabel,
  placeholder,
  disabled,
  ariaLabel,
  triggerClassName,
}: TransactionAccountSelectProps) {
  const filteredAccounts = useMemo(
    () => filterAccountsByCurrency(accounts, requiredCurrency),
    [accounts, requiredCurrency]
  )
  const grouped = useMemo(
    () => groupAccountOptions(filteredAccounts),
    [filteredAccounts]
  )
  const noChangeValue = noChange?.value
  const noChangeLabel = noChange?.label
  const unassignedValue = unassigned?.value
  const unassignedLabel = unassigned?.label
  const sentinels = useMemo(
    () =>
      buildSentinelItems(
        sentinelFromPrimitive(noChangeValue, noChangeLabel),
        sentinelFromPrimitive(unassignedValue, unassignedLabel)
      ),
    [noChangeValue, noChangeLabel, unassignedValue, unassignedLabel]
  )
  const items = useMemo(
    () =>
      composeAccountSelectItems(
        grouped,
        sentinels,
        getFallbackAccountItem(filteredAccounts, sentinels, value, fallbackLabel)
      ),
    [grouped, filteredAccounts, sentinels, value, fallbackLabel]
  )
  const fallbackItem = getFallbackAccountItem(
    filteredAccounts,
    sentinels,
    value,
    fallbackLabel
  )
  const selectedProvisional = isProvisionalAccount(filteredAccounts, value)

  return (
    <Select
      items={items}
      value={value}
      disabled={disabled}
      onValueChange={(next) => onValueChange(next ?? "")}
    >
      <SelectTrigger className={triggerClassName ?? "w-full"} aria-label={ariaLabel}>
        <SelectValue placeholder={placeholder} />
        {selectedProvisional ? <ProvisionalBadge className="ml-auto" /> : null}
      </SelectTrigger>
      <SelectContent>
        {sentinels.map((sentinel) => (
          <AccountItemRow
            key={sentinel.value}
            value={sentinel.value}
            label={sentinel.label}
          />
        ))}
        <SelectGroup>
          {grouped.confirmed.map((account) => (
            <AccountItemRow
              key={account.id}
              value={account.id}
              label={account.name}
            />
          ))}
        </SelectGroup>
        <ProvisionalGroup accounts={grouped.provisional} />
        {fallbackItem ? (
          <AccountItemRow value={fallbackItem.value} label={fallbackItem.label} />
        ) : null}
      </SelectContent>
    </Select>
  )
}
