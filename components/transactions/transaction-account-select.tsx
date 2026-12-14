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
  buildAccountSelectItems,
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

function ProvisionalBadge() {
  return (
    <Badge variant="outline" className="ml-auto">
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
      {provisional ? <ProvisionalBadge /> : null}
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
  const sentinels = buildSentinelItems(noChange, unassigned)
  const items = useMemo(
    () =>
      buildAccountSelectItems({
        accounts,
        value,
        requiredCurrency,
        noChange,
        unassigned,
        fallbackLabel,
      }),
    [accounts, value, requiredCurrency, noChange, unassigned, fallbackLabel]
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
        {selectedProvisional ? <ProvisionalBadge /> : null}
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
