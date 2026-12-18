"use client"

import Link from "next/link"

import { useToastManager } from "@/components/ui/toast"
import type { EmptiedProvisionalAccount } from "@/lib/api/types.generated"

type ToastManager = ReturnType<typeof useToastManager>

function formatEmptiedNames(
  accounts: readonly EmptiedProvisionalAccount[]
): string {
  const names = accounts.slice(0, 2).map((account) => account.name)
  const extraCount = accounts.length - names.length
  return extraCount > 0
    ? `${names.join(", ")} and ${extraCount} more`
    : names.join(", ")
}

function formatEmptiedDescription(
  accounts: readonly EmptiedProvisionalAccount[]
): string {
  const names = formatEmptiedNames(accounts)
  return accounts.length === 1
    ? `1 provisional account now has no transactions: ${names}`
    : `${accounts.length} provisional accounts now have no transactions: ${names}`
}

export function notifyEmptiedProvisionalAccounts(
  manager: ToastManager,
  accounts: readonly EmptiedProvisionalAccount[] | null | undefined
): void {
  if (!accounts?.length) return
  manager.add({
    title:
      accounts.length === 1
        ? "Provisional account emptied"
        : "Provisional accounts emptied",
    type: "info",
    description: formatEmptiedDescription(accounts),
    timeout: 10000,
    data: {
      details: (
        <Link href="/accounts" className="underline">
          Review on Accounts
        </Link>
      ),
    },
  })
}
