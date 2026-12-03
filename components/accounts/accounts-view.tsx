"use client"

import { AccountCard } from "./account-card"
import { IconTooltip } from "@/components/icon-tooltip"
import { LocaleSetupAlert } from "@/components/locale/locale-setup-alert"
import { TransferFormDialog } from "@/components/transfer/transfer-form-dialog"
import { useHasOpened } from "@/hooks/use-has-opened"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  RotateCwIcon,
  XIcon,
} from "lucide-react"
import dynamic from "next/dynamic"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { PageLayout } from "@/components/PageLayout"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { DrawerTrigger } from "@/components/ui/drawer"
import { Skeleton } from "@/components/ui/skeleton"
import {
  accountsQuery,
  confirmAccountApi,
  deleteAccountApi,
} from "@/lib/api/accounts"
import { localeQuery } from "@/lib/api/settings"
import { type AccountSummary } from "@/lib/api/types.generated"
import { formatMinorCurrency } from "@/lib/format"

const AccountFormDialog = dynamic(() =>
  import("@/components/accounts/account-form-dialog").then(
    (mod) => mod.AccountFormDialog
  )
)
const ReconcileAccountDialog = dynamic(() =>
  import("@/components/accounts/reconcile-account-dialog").then(
    (mod) => mod.ReconcileAccountDialog
  )
)
const MergeAccountDialog = dynamic(() =>
  import("@/components/accounts/merge-account-dialog").then(
    (mod) => mod.MergeAccountDialog
  )
)

function preloadAccountFormDialog() {
  void import("@/components/accounts/account-form-dialog").catch(() => {})
}

function preloadReconcileAccountDialog() {
  void import("@/components/accounts/reconcile-account-dialog").catch(() => {})
}

function preloadMergeAccountDialog() {
  void import("@/components/accounts/merge-account-dialog").catch(() => {})
}

export function AccountsView() {
  const queryClient = useQueryClient()
  const accounts = useQuery(accountsQuery())
  const settings = useQuery(localeQuery())

  const formTrigger = useRef<HTMLButtonElement>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [editingAccount, setEditingAccount] = useState<AccountSummary | null>(
    null
  )
  const [reconcilingAccount, setReconcilingAccount] =
    useState<AccountSummary | null>(null)
  const [mergingAccount, setMergingAccount] = useState<AccountSummary | null>(
    null
  )
  const hasOpenedForm = useHasOpened(formOpen)
  const hasOpenedReconcile = useHasOpened(reconcilingAccount !== null)
  const hasOpenedMerge = useHasOpened(mergingAccount !== null)
  const [toast, setToast] = useState<{
    kind: "success" | "error"
    message: string
  } | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  const showToast = useCallback(
    (kind: "success" | "error", message: string) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current)
        toastTimerRef.current = null
      }
      setToast({ kind, message })
      if (kind === "success") {
        toastTimerRef.current = window.setTimeout(() => {
          setToast(null)
          toastTimerRef.current = null
        }, 4500)
      }
    },
    []
  )

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

  function openAccountForm(
    account: AccountSummary | null,
    trigger: HTMLButtonElement
  ) {
    formTrigger.current = trigger
    setEditingAccount(account)
    setFormOpen(true)
  }

  const primaryCurrency = settings.data?.currency ?? ""
  const hasCurrency = Boolean(primaryCurrency)
  const provisionalCount = (accounts.data ?? []).reduce(
    (count, account) => count + Number(account.status === "provisional"),
    0
  )

  const sortedAccounts = useMemo(() => {
    const list = accounts.data ?? []
    return [...list].sort(
      (a, b) =>
        Number(b.status === "provisional") - Number(a.status === "provisional")
    )
  }, [accounts.data])

  const balanceSummary = useMemo(() => {
    const list = accounts.data ?? []
    if (!primaryCurrency || list.length < 2) return null
    const inPrimary = list.filter(
      (a) => a.currency === primaryCurrency && a.computed_balance_minor !== null
    )
    if (inPrimary.length === 0) return null
    let availableMinor = 0
    let availableCount = 0
    let creditOwedMinor = 0
    let creditCount = 0
    for (const acc of inPrimary) {
      const bal = acc.computed_balance_minor ?? 0
      if (acc.type === "credit_card") {
        creditOwedMinor += bal
        creditCount += 1
      } else {
        availableMinor += bal
        availableCount += 1
      }
    }
    return {
      currency: primaryCurrency,
      availableMinor,
      availableCount,
      creditOwedMinor,
      creditCount,
      excludedCount: list.length - inPrimary.length,
    }
  }, [accounts.data, primaryCurrency])

  const confirmMutation = useMutation({
    mutationFn: confirmAccountApi,
    onSuccess: (_data, accountId) => {
      const name = accounts.data?.find((a) => a.id === accountId)?.name
      showToast("success", name ? `Confirmed ${name}.` : "Account confirmed.")
      void queryClient.invalidateQueries({ queryKey: ["accounts"] })
      void queryClient.invalidateQueries({ queryKey: ["sync-status"] })
    },
    onError: (err) => {
      showToast(
        "error",
        err instanceof Error ? err.message : "Could not confirm account."
      )
    },
  })

  const deleteMutation = useMutation({
    mutationFn: deleteAccountApi,
    onSuccess: (_data, accountId) => {
      const name = accounts.data?.find((a) => a.id === accountId)?.name
      showToast("success", name ? `Deleted ${name}.` : "Account deleted.")
      void queryClient.invalidateQueries({ queryKey: ["accounts"] })
      void queryClient.invalidateQueries({ queryKey: ["senders"] })
      void queryClient.invalidateQueries({ queryKey: ["spending"] })
      void queryClient.invalidateQueries({ queryKey: ["transactions"] })
      void queryClient.invalidateQueries({ queryKey: ["sync-status"] })
    },
    onError: (err) => {
      showToast(
        "error",
        err instanceof Error ? err.message : "Could not delete account."
      )
    },
  })

  return (
    <PageLayout
      title="Accounts"
      subtitle="Manage credit cards, debit cards, and digital wallets and reconcile
            their balances."
      actions={
        <>
          {(accounts.data?.length ?? 0) < 2 ? (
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
              timezone={settings.data?.timezone}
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
            onClick={(event) => openAccountForm(null, event.currentTarget)}
          >
            Add account
          </Button>
        </>
      }
    >
      {!settings.isPending && !hasCurrency && (
        <LocaleSetupAlert showTitle={false}>
          Configure your country and currency in Settings before adding
          accounts.
        </LocaleSetupAlert>
      )}

      {balanceSummary && (
        <div className="space-y-2 rounded-2xl bg-summary px-6 py-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <span
                  aria-hidden="true"
                  className="inline-block size-2 rounded-full bg-wallet ring-1 ring-foreground/15"
                />
                Total available ({balanceSummary.availableCount}{" "}
                {balanceSummary.availableCount === 1 ? "account" : "accounts"})
              </p>
              <p className="mt-0.5 font-heading text-xl font-semibold tabular-nums">
                {formatMinorCurrency(
                  balanceSummary.availableMinor,
                  balanceSummary.currency
                )}
              </p>
            </div>
            {balanceSummary.creditCount > 0 && (
              <div className="sm:border-l sm:border-border/60 sm:pl-6">
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span
                    aria-hidden="true"
                    className="inline-block size-2 rounded-full bg-credit ring-1 ring-foreground/15"
                  />
                  Total credit owed ({balanceSummary.creditCount}{" "}
                  {balanceSummary.creditCount === 1 ? "card" : "cards"})
                </p>
                <p className="mt-0.5 font-heading text-xl font-semibold tabular-nums">
                  {formatMinorCurrency(
                    balanceSummary.creditOwedMinor,
                    balanceSummary.currency
                  )}
                </p>
              </div>
            )}
          </div>
          {balanceSummary.excludedCount > 0 && (
            <p className="text-xs text-muted-foreground">
              Excludes {balanceSummary.excludedCount}{" "}
              {balanceSummary.excludedCount === 1 ? "account" : "accounts"} with
              unknown balance or a different currency.
            </p>
          )}
        </div>
      )}

      {accounts.isPending ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-56 w-full" />
          <Skeleton className="h-56 w-full" />
        </div>
      ) : accounts.isError ? (
        <Alert variant="destructive">
          <AlertCircleIcon className="size-4" />
          <AlertTitle>Could not load accounts</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>
              {accounts.error instanceof Error
                ? accounts.error.message
                : "An unexpected error occurred while fetching your accounts."}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void accounts.refetch()}
            >
              <RotateCwIcon className="size-3.5" aria-hidden="true" />
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      ) : (accounts.data ?? []).length === 0 ? (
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
              onClick={(event) => openAccountForm(null, event.currentTarget)}
            >
              Add account
            </Button>
          </CardContent>
        </Card>
      ) : provisionalCount > 0 ? (
        <div className="space-y-6">
          <section className="space-y-3">
            <div>
              <h2 className="font-heading text-sm font-medium text-foreground">
                Needs review ({provisionalCount})
              </h2>
              <p className="text-xs text-muted-foreground">
                Confirm each provisional account, set its balance, or merge
                duplicates into an existing account.
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {sortedAccounts
                .filter((account) => account.status === "provisional")
                .map((account) => (
                  <AccountCard
                    key={account.id}
                    account={account}
                    timezone={settings.data?.timezone}
                    confirming={
                      confirmMutation.isPending &&
                      confirmMutation.variables === account.id
                    }
                    onConfirm={confirmMutation.mutate}
                    preloadAccountFormDialog={preloadAccountFormDialog}
                    preloadReconcileAccountDialog={
                      preloadReconcileAccountDialog
                    }
                    preloadMergeAccountDialog={preloadMergeAccountDialog}
                    openAccountForm={openAccountForm}
                    setReconcilingAccount={setReconcilingAccount}
                    setMergingAccount={setMergingAccount}
                    deleting={
                      deleteMutation.isPending &&
                      deleteMutation.variables === account.id
                    }
                    deleteError={
                      deleteMutation.isError &&
                      deleteMutation.variables === account.id
                        ? deleteMutation.error instanceof Error
                          ? deleteMutation.error.message
                          : "Could not delete account."
                        : null
                    }
                    onClearDeleteError={() => deleteMutation.reset()}
                    onDelete={deleteMutation.mutate}
                  />
                ))}
            </div>
          </section>
          {sortedAccounts.some(
            (account) => account.status !== "provisional"
          ) && (
            <section className="space-y-3">
              <h2 className="font-heading text-sm font-medium text-foreground">
                Confirmed accounts
              </h2>
              <div className="grid gap-4 md:grid-cols-2">
                {sortedAccounts
                  .filter((account) => account.status !== "provisional")
                  .map((account) => (
                    <AccountCard
                      key={account.id}
                      account={account}
                      timezone={settings.data?.timezone}
                      confirming={
                        confirmMutation.isPending &&
                        confirmMutation.variables === account.id
                      }
                      onConfirm={confirmMutation.mutate}
                      preloadAccountFormDialog={preloadAccountFormDialog}
                      preloadReconcileAccountDialog={
                        preloadReconcileAccountDialog
                      }
                      preloadMergeAccountDialog={preloadMergeAccountDialog}
                      openAccountForm={openAccountForm}
                      setReconcilingAccount={setReconcilingAccount}
                      setMergingAccount={setMergingAccount}
                      deleting={
                        deleteMutation.isPending &&
                        deleteMutation.variables === account.id
                      }
                      deleteError={
                        deleteMutation.isError &&
                        deleteMutation.variables === account.id
                          ? deleteMutation.error instanceof Error
                            ? deleteMutation.error.message
                            : "Could not delete account."
                          : null
                      }
                      onClearDeleteError={() => deleteMutation.reset()}
                      onDelete={deleteMutation.mutate}
                    />
                  ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {sortedAccounts.map((account) => (
            <AccountCard
              key={account.id}
              account={account}
              timezone={settings.data?.timezone}
              confirming={
                confirmMutation.isPending &&
                confirmMutation.variables === account.id
              }
              onConfirm={confirmMutation.mutate}
              preloadAccountFormDialog={preloadAccountFormDialog}
              preloadReconcileAccountDialog={preloadReconcileAccountDialog}
              preloadMergeAccountDialog={preloadMergeAccountDialog}
              openAccountForm={openAccountForm}
              setReconcilingAccount={setReconcilingAccount}
              setMergingAccount={setMergingAccount}
              deleting={
                deleteMutation.isPending &&
                deleteMutation.variables === account.id
              }
              deleteError={
                deleteMutation.isError &&
                deleteMutation.variables === account.id
                  ? deleteMutation.error instanceof Error
                    ? deleteMutation.error.message
                    : "Could not delete account."
                  : null
              }
              onClearDeleteError={() => deleteMutation.reset()}
              onDelete={deleteMutation.mutate}
            />
          ))}
        </div>
      )}

      {hasOpenedForm && (
        <AccountFormDialog
          open={formOpen}
          onOpenChange={setFormOpen}
          account={editingAccount}
          currency={settings.data?.currency ?? "USD"}
          timezone={settings.data?.timezone}
          formTrigger={formTrigger}
          onSaved={(message) => showToast("success", message)}
        />
      )}

      {hasOpenedReconcile && (
        <ReconcileAccountDialog
          open={reconcilingAccount !== null}
          onOpenChange={(open) => {
            if (!open) setReconcilingAccount(null)
          }}
          account={reconcilingAccount}
          timezone={settings.data?.timezone}
          onReconciled={(message) => showToast("success", message)}
        />
      )}

      {hasOpenedMerge && (
        <MergeAccountDialog
          open={mergingAccount !== null}
          onOpenChange={(open) => {
            if (!open) setMergingAccount(null)
          }}
          sourceAccount={mergingAccount}
          allAccounts={accounts.data ?? []}
          onMerged={(message) => showToast("success", message)}
        />
      )}

      {toast && (
        <div
          role={toast.kind === "error" ? "alert" : "status"}
          aria-live={toast.kind === "error" ? "assertive" : "polite"}
          className={`fixed top-20 right-4 left-4 z-50 flex max-w-sm items-center gap-2.5 rounded-4xl border px-4 py-2.5 text-sm sm:right-6 sm:left-auto ${
            toast.kind === "error"
              ? "border-destructive/30 bg-card text-destructive"
              : "border-border bg-card text-foreground"
          }`}
        >
          {toast.kind === "error" ? (
            <AlertCircleIcon className="size-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2Icon
              className="size-4 shrink-0 text-primary"
              aria-hidden="true"
            />
          )}
          <span className="min-w-0 flex-1">{toast.message}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
            className="rounded-full p-0.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <XIcon className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </PageLayout>
  )
}
