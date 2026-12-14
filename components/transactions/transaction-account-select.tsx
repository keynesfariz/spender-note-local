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

function useAccountSelectSentinel(
  sentinel: AccountSelectSentinel | null | undefined
) {
  const sentinelValue = sentinel?.value
  const sentinelLabel = sentinel?.label
  return useMemo(
    () => sentinelFromPrimitive(sentinelValue, sentinelLabel),
    [sentinelValue, sentinelLabel]
  )
}

function SentinelRows({
  sentinels,
}: {
  sentinels: readonly AccountSelectSentinel[]
}) {
  return (
    <>
      {sentinels.map((sentinel) => (
        <AccountItemRow
          key={sentinel.value}
          value={sentinel.value}
          label={sentinel.label}
        />
      ))}
    </>
  )
}

function ConfirmedGroup({ accounts }: { accounts: AccountOption[] }) {
  return (
    <SelectGroup>
      {accounts.map((account) => (
        <AccountItemRow
          key={account.id}
          value={account.id}
          label={account.name}
        />
      ))}
    </SelectGroup>
  )
}

function FallbackRow({
  items,
  accounts,
  sentinels,
  value,
}: {
  items: ReturnType<typeof buildAccountSelectItems>
  accounts: readonly AccountOption[]
  sentinels: readonly AccountSelectSentinel[]
  value: string
}) {
  const knownValues = new Set([
    ...accounts.map((account) => account.id),
    ...sentinels.map((sentinel) => sentinel.value),
  ])
  const fallbackItem = items.find(
    (item) => item.value === value && !knownValues.has(item.value)
  )
  if (!fallbackItem) return null
  return (
    <AccountItemRow value={fallbackItem.value} label={fallbackItem.label} />
  )
}

function AccountSelectTrigger({
  ariaLabel,
  placeholder,
  provisional,
  triggerClassName,
}: {
  ariaLabel?: string
  placeholder?: string
  provisional: boolean
  triggerClassName?: string
}) {
  return (
    <SelectTrigger
      className={triggerClassName ?? "w-full"}
      aria-label={ariaLabel}
    >
      <SelectValue placeholder={placeholder} />
      {provisional ? <ProvisionalBadge className="ml-auto" /> : null}
    </SelectTrigger>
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
  const noChangeSentinel = useAccountSelectSentinel(noChange)
  const unassignedSentinel = useAccountSelectSentinel(unassigned)
  const sentinels = useMemo(
    () => buildSentinelItems(noChangeSentinel, unassignedSentinel),
    [noChangeSentinel, unassignedSentinel]
  )
  const items = useMemo(
    () =>
      buildAccountSelectItems({
        accounts: filteredAccounts,
        value,
        noChange: noChangeSentinel,
        unassigned: unassignedSentinel,
        fallbackLabel,
      }),
    [filteredAccounts, value, noChangeSentinel, unassignedSentinel, fallbackLabel]
  )
  const selectedProvisional = isProvisionalAccount(filteredAccounts, value)

  return (
    <Select
      items={items}
      value={value}
      disabled={disabled}
      onValueChange={(next) => onValueChange(next ?? "")}
    >
      <AccountSelectTrigger
        ariaLabel={ariaLabel}
        placeholder={placeholder}
        provisional={selectedProvisional}
        triggerClassName={triggerClassName}
      />
      <SelectContent>
        <SentinelRows sentinels={sentinels} />
        <ConfirmedGroup accounts={grouped.confirmed} />
        <ProvisionalGroup accounts={grouped.provisional} />
        <FallbackRow
          items={items}
          accounts={filteredAccounts}
          sentinels={sentinels}
          value={value}
        />
      </SelectContent>
    </Select>
  )
}
