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

export function buildGroupedAccountSelectItems(
  input: Omit<BuildAccountSelectItemsInput, "requiredCurrency">
) {
  const sentinels = buildSentinelItems(input.noChange, input.unassigned)
  const confirmed: AccountOption[] = []
  const provisional: AccountOption[] = []
  const confirmedItems: AccountSelectItem[] = []
  const provisionalItems: AccountSelectItem[] = []
  let valueFound = false
  for (const account of input.accounts) {
    const item = { value: account.id, label: account.name }
    if (account.status === "provisional") {
      provisional.push(account)
      provisionalItems.push(item)
    } else {
      confirmed.push(account)
      confirmedItems.push(item)
    }
    if (account.id === input.value) valueFound = true
  }
  const sentinelFound = sentinels.some(
    (sentinel) => sentinel.value === input.value
  )
  const fallbackItem =
    input.value && !valueFound && !sentinelFound
      ? { value: input.value, label: input.fallbackLabel || "Unknown account" }
      : null
  const items: AccountSelectItem[] = [
    ...sentinels,
    ...confirmedItems,
    ...provisionalItems,
    ...(fallbackItem ? [fallbackItem] : []),
  ]
  return { items, confirmed, provisional, fallbackItem }
}

export function buildAccountSelectItems(
  input: BuildAccountSelectItemsInput
): AccountSelectItem[] {
  return buildGroupedAccountSelectItems({
    ...input,
    accounts: filterAccountsByCurrency(input.accounts, input.requiredCurrency),
  }).items
}
