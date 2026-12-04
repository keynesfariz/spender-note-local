import type { AccountType } from "@/lib/api"

export type AccountTypeBadgeStyle = {
  className: string
  label: string
}

const CREDIT_CARD_BADGE: AccountTypeBadgeStyle = {
  className: "bg-credit text-credit-foreground",
  label: "Credit",
}

const WALLET_BADGE: AccountTypeBadgeStyle = {
  className: "bg-wallet text-wallet-foreground",
  label: "Wallet",
}

export function getAccountTypeBadge(
  type?: AccountType | string | null
): AccountTypeBadgeStyle {
  return type === "credit_card" ? CREDIT_CARD_BADGE : WALLET_BADGE
}

export function getAccountTypeBadgeClass(
  type?: AccountType | string | null
): string {
  return getAccountTypeBadge(type).className
}

export function getAccountTypeShortLabel(
  type?: AccountType | string | null
): string {
  return getAccountTypeBadge(type).label
}
