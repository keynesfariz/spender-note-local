"use client"

import { AccountCard } from "./account-card"
import { IconTooltip } from "@/components/icon-tooltip"
import { TransferFormDialog } from "@/components/transfer/transfer-form-dialog"
import { AlertCircleIcon, RotateCwIcon } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { DrawerTrigger } from "@/components/ui/drawer"
import { Skeleton } from "@/components/ui/skeleton"
import { type AccountSummary } from "@/lib/api/types.generated"
import { getErrorMessage } from "@/lib/errors"
import { formatMinorCurrency } from "@/lib/format"
import { preloadAccountFormDialog } from "./preload-account-dialogs"

interface BalanceSummary {
  currency: string
  availableMinor: number
  availableCount: number
  creditOwedMinor: number
  creditCount: number
  excludedCount: number
}

function sumAccountBalances(
  accounts: Array<AccountSummary & { computed_balance_minor: number }>
): number {
  let total = 0
  for (const acc of accounts) {
    total += acc.computed_balance_minor
  }
  return total
}

export function computeBalanceSummary(
  list: AccountSummary[],
  primaryCurrency: string
): BalanceSummary | null {
  if (!primaryCurrency || list.length < 2) return null
  const inPrimary = list.filter(
    (a): a is AccountSummary & { computed_balance_minor: number } =>
      a.currency === primaryCurrency && a.computed_balance_minor !== null
  )
  if (inPrimary.length === 0) return null

  const creditCards = inPrimary.filter((a) => a.type === "credit_card")
  const availableAccounts = inPrimary.filter((a) => a.type !== "credit_card")

  return {
    currency: primaryCurrency,
    availableMinor: sumAccountBalances(availableAccounts),
    availableCount: availableAccounts.length,
    creditOwedMinor: sumAccountBalances(creditCards),
    creditCount: creditCards.length,
    excludedCount: list.length - inPrimary.length,
  }
}

export function sortAccountsProvisionalFirst(list: AccountSummary[]) {
  return [...list].sort(
    (a, b) =>
      Number(b.status === "provisional") - Number(a.status === "provisional")
  )
}

export function AccountsHeaderActions({
  accountCount,
  hasCurrency,
  timezone,
  onCreateAccount,
}: {
  accountCount: number
  hasCurrency: boolean
  timezone: string | null | undefined
  onCreateAccount: (trigger: HTMLButtonElement | null) => void
}) {
  return (
    <>
      {accountCount < 2 ? (
        <IconTooltip label="Add at least two accounts to record a transfer.">
          <span className="inline-flex">
            <Button type="button" variant="outline" disabled>
              Transfer
            </Button>
          </span>
        </IconTooltip>
      ) : (
        <TransferFormDialog
          targets={[{}]}
          timezone={timezone}
          trigger={
            <DrawerTrigger
              render={<Button type="button" variant="outline" />}
              disabled={!hasCurrency}
            >
              Transfer
            </DrawerTrigger>
          }
        />
      )}
      <Button
        type="button"
        disabled={!hasCurrency}
        onPointerEnter={preloadAccountFormDialog}
        onFocus={preloadAccountFormDialog}
        onClick={(event) => onCreateAccount(event.currentTarget)}
      >
        Add account
      </Button>
    </>
  )
}

export function AccountsBalanceSummary({
  summary,
}: {
  summary: BalanceSummary
}) {
  return (
    <div className="space-y-2 rounded-2xl bg-summary px-6 py-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <span
              aria-hidden="true"
              className="inline-block size-2 rounded-full bg-wallet ring-1 ring-foreground/15"
            />
            Total available ({summary.availableCount}{" "}
            {summary.availableCount === 1 ? "account" : "accounts"})
          </p>
          <p className="mt-0.5 font-heading text-xl font-semibold tabular-nums">
            {formatMinorCurrency(summary.availableMinor, summary.currency)}
          </p>
        </div>
        {summary.creditCount > 0 && (
          <div className="sm:border-l sm:border-border/60 sm:pl-6">
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className="inline-block size-2 rounded-full bg-credit ring-1 ring-foreground/15"
              />
              Total credit owed ({summary.creditCount}{" "}
              {summary.creditCount === 1 ? "card" : "cards"})
            </p>
            <p className="mt-0.5 font-heading text-xl font-semibold tabular-nums">
              {formatMinorCurrency(summary.creditOwedMinor, summary.currency)}
            </p>
          </div>
        )}
      </div>
      {summary.excludedCount > 0 && (
        <p className="text-xs text-muted-foreground">
          Excludes {summary.excludedCount}{" "}
          {summary.excludedCount === 1 ? "account" : "accounts"} with unknown
          balance or a different currency.
        </p>
      )}
    </div>
  )
}

interface AccountCardGridProps {
  accounts: AccountSummary[]
  timezone: string | null | undefined
  confirmingAccountId: string | null
  onConfirm: (id: string) => void
  onEdit: (account: AccountSummary, trigger: HTMLButtonElement | null) => void
  onReconcile: (account: AccountSummary) => void
  onMerge: (account: AccountSummary) => void
  onDelete: (account: AccountSummary) => void
}

function AccountCardGrid({
  accounts,
  timezone,
  confirmingAccountId,
  onConfirm,
  onEdit,
  onReconcile,
  onMerge,
  onDelete,
}: AccountCardGridProps) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {accounts.map((account) => (
        <AccountCard
          key={account.id}
          account={account}
          timezone={timezone}
          confirming={confirmingAccountId === account.id}
          onConfirm={onConfirm}
          onEdit={onEdit}
          onReconcile={onReconcile}
          onMerge={onMerge}
          onDelete={onDelete}
        />
      ))}
    </div>
  )
}

export function AccountsContent({
  isPending,
  isError,
  error,
  onRetry,
  sortedAccounts,
  hasCurrency,
  timezone,
  confirmingAccountId,
  onCreateAccount,
  onConfirm,
  onEdit,
  onReconcile,
  onMerge,
  onDelete,
}: {
  isPending: boolean
  isError: boolean
  error: unknown
  onRetry: () => void
  sortedAccounts: AccountSummary[]
  hasCurrency: boolean
  timezone: string | null | undefined
  confirmingAccountId: string | null
  onCreateAccount: (trigger: HTMLButtonElement | null) => void
  onConfirm: (id: string) => void
  onEdit: (account: AccountSummary, trigger: HTMLButtonElement | null) => void
  onReconcile: (account: AccountSummary) => void
  onMerge: (account: AccountSummary) => void
  onDelete: (account: AccountSummary) => void
}) {
  if (isPending) {
    return (
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    )
  }

  if (isError) {
    return (
      <Alert variant="destructive">
        <AlertCircleIcon className="size-4" />
        <AlertTitle>Could not load accounts</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
          <span>
            {getErrorMessage(
              error,
              "An unexpected error occurred while fetching your accounts."
            )}
          </span>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            <RotateCwIcon className="size-3.5" aria-hidden="true" />
            Retry
          </Button>
        </AlertDescription>
      </Alert>
    )
  }

  if (sortedAccounts.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center">
          <p className="font-medium">No accounts yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Add a card or wallet to track balances and match transactions.
          </p>
          <Button
            type="button"
            className="mt-4"
            disabled={!hasCurrency}
            onPointerEnter={preloadAccountFormDialog}
            onFocus={preloadAccountFormDialog}
            onClick={(event) => onCreateAccount(event.currentTarget)}
          >
            Add account
          </Button>
        </CardContent>
      </Card>
    )
  }

  const gridProps = {
    timezone,
    confirmingAccountId,
    onConfirm,
    onEdit,
    onReconcile,
    onMerge,
    onDelete,
  }

  const provisionalAccounts = sortedAccounts.filter(
    (account) => account.status === "provisional"
  )
  if (provisionalAccounts.length === 0) {
    return <AccountCardGrid accounts={sortedAccounts} {...gridProps} />
  }

  const confirmedAccounts = sortedAccounts.filter(
    (account) => account.status !== "provisional"
  )

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div>
          <h2 className="font-heading text-sm font-medium text-foreground">
            Needs review ({provisionalAccounts.length})
          </h2>
          <p className="text-xs text-muted-foreground">
            Confirm each provisional account, set its balance, or merge
            duplicates into an existing account.
          </p>
        </div>
        <AccountCardGrid accounts={provisionalAccounts} {...gridProps} />
      </section>
      {confirmedAccounts.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-heading text-sm font-medium text-foreground">
            Confirmed accounts
          </h2>
          <AccountCardGrid accounts={confirmedAccounts} {...gridProps} />
        </section>
      )}
    </div>
  )
}
