import type { AccountOption } from "./api/types.generated"

type AccountSelectItem = {
  value: string
  label: string
}

export type AccountSelectSentinel = {
  value: string
  label: string
}

type AccountOptionGroups = {
  confirmed: AccountOption[]
  provisional: AccountOption[]
}

type BuildAccountSelectItemsInput = {
  accounts: readonly AccountOption[]
  value?: string | null
  requiredCurrency?: string | null
  noChange?: AccountSelectSentinel | null
  unassigned?: AccountSelectSentinel | null
  fallbackLabel?: string | null
}

export function findAccountById(
  accounts: readonly AccountOption[],
  id: string | null | undefined
): AccountOption | undefined {
  return id ? accounts.find((account) => account.id === id) : undefined
}

export function filterAccountsByCurrency(
  accounts: readonly AccountOption[],
  requiredCurrency?: string | null
): AccountOption[] {
  return requiredCurrency
    ? accounts.filter((account) => account.currency === requiredCurrency)
    : [...accounts]
}

export function groupAccountOptions(
  accounts: readonly AccountOption[]
): AccountOptionGroups {
  return {
    confirmed: accounts.filter((account) => account.status !== "provisional"),
    provisional: accounts.filter(
      (account) => account.status === "provisional"
    ),
  }
}

export function isProvisionalAccount(
  accounts: readonly AccountOption[],
  id: string | null | undefined
): boolean {
  return findAccountById(accounts, id)?.status === "provisional"
}

export function buildSentinelItems(
  noChange?: AccountSelectSentinel | null,
  unassigned?: AccountSelectSentinel | null
): AccountSelectSentinel[] {
  return [noChange, unassigned].filter(
    (sentinel): sentinel is AccountSelectSentinel => Boolean(sentinel)
  )
}

export function getFallbackAccountItem(
  accounts: readonly AccountOption[],
  sentinels: readonly AccountSelectSentinel[],
  value: string | null | undefined,
  fallbackLabel?: string | null
): AccountSelectItem | null {
  if (!value) return null
  if (findAccountById(accounts, value)) return null
  if (sentinels.some((sentinel) => sentinel.value === value)) return null
  return { value, label: fallbackLabel || "Unknown account" }
}

export function buildAccountSelectItems(
  input: BuildAccountSelectItemsInput
): AccountSelectItem[] {
  const accounts = filterAccountsByCurrency(
    input.accounts,
    input.requiredCurrency
  )
  const grouped = groupAccountOptions(accounts)
  const sentinels = buildSentinelItems(input.noChange, input.unassigned)
  const items: AccountSelectItem[] = [
    ...sentinels,
    ...[...grouped.confirmed, ...grouped.provisional].map((account) => ({
      value: account.id,
      label: account.name,
    })),
  ]
  const fallback = getFallbackAccountItem(
    accounts,
    sentinels,
    input.value,
    input.fallbackLabel
  )
  return fallback ? [...items, fallback] : items
}
