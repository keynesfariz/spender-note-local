"use client"

import { AccountCard } from "./account-card"
import { IconTooltip } from "@/components/icon-tooltip"
import { LocaleSetupAlert } from "@/components/locale/locale-setup-alert"
import { TransferFormDialog } from "@/components/transfer/transfer-form-dialog"
import { useHasOpened } from "@/hooks/use-has-opened"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertCircleIcon, RotateCwIcon } from "lucide-react"
import dynamic from "next/dynamic"
import { useCallback, useMemo, useRef, useState, type RefObject } from "react"

import { PageLayout } from "@/components/PageLayout"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { DrawerTrigger } from "@/components/ui/drawer"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/toast"
import {
  accountsQuery,
  confirmAccountApi,
  deleteAccountApi,
  invalidateAccountRelatedQueries,
} from "@/lib/api/accounts"
import { localeQuery } from "@/lib/api/settings"
import { type AccountSummary } from "@/lib/api/types.generated"
import { getErrorMessage } from "@/lib/errors"
import { formatMinorCurrency } from "@/lib/format"
import { preloadAccountFormDialog } from "./preload-account-dialogs"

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

interface BalanceSummary {
  currency: string
  availableMinor: number
  availableCount: number
  creditOwedMinor: number
  creditCount: number
  excludedCount: number
}

function computeBalanceSummary(
  list: AccountSummary[],
  primaryCurrency: string
): BalanceSummary | null {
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
}

function AccountsHeaderActions({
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

function AccountsBalanceSummary({ summary }: { summary: BalanceSummary }) {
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

function AccountsContent({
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

function DeleteAccountAlertDialog({
  deletingAccount,
  isPending,
  isError,
  error,
  failedAccountId,
  onClose,
  onConfirmDelete,
}: {
  deletingAccount: AccountSummary | null
  isPending: boolean
  isError: boolean
  error: unknown
  failedAccountId: string | undefined
  onClose: () => void
  onConfirmDelete: (accountId: string) => void
}) {
  return (
    <AlertDialog
      open={deletingAccount !== null}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose()
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {deletingAccount?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently deletes {deletingAccount?.name} and removes its
            identifiers and reconciliation history. Existing transactions stay
            in your ledger as unassigned. This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {isError && failedAccountId === deletingAccount?.id && (
          <Alert variant="destructive">
            <AlertDescription>
              {getErrorMessage(error, "Could not delete account.")}
            </AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            disabled={isPending}
            onClick={() => {
              if (deletingAccount) onConfirmDelete(deletingAccount.id)
            }}
          >
            {isPending ? "Deleting..." : "Delete account permanently"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function useAccountsMutations(
  accountsData: AccountSummary[] | undefined,
  onDeleted: () => void
) {
  const queryClient = useQueryClient()

  const confirmMutation = useMutation({
    mutationFn: confirmAccountApi,
    onSuccess: (_data, accountId) => {
      const name = accountsData?.find((a) => a.id === accountId)?.name
      toast.add({
        type: "success",
        title: name ? `Confirmed ${name}.` : "Account confirmed.",
      })
      void queryClient.invalidateQueries({ queryKey: ["accounts"] })
      void queryClient.invalidateQueries({ queryKey: ["sync-status"] })
    },
    onError: (err) => {
      toast.add({
        type: "error",
        title: getErrorMessage(err, "Could not confirm account."),
        timeout: 0,
        priority: "high",
      })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: deleteAccountApi,
    onSuccess: (_data, accountId) => {
      const name = accountsData?.find((a) => a.id === accountId)?.name
      onDeleted()
      toast.add({
        type: "success",
        title: name ? `Deleted ${name}.` : "Account deleted.",
      })
      invalidateAccountRelatedQueries(queryClient)
    },
  })

  const confirmingAccountId = confirmMutation.isPending
    ? (confirmMutation.variables ?? null)
    : null

  return { confirmMutation, deleteMutation, confirmingAccountId }
}

function AccountsDialogs({
  formOpen,
  formSession,
  editingAccount,
  reconcilingAccount,
  mergingAccount,
  allAccounts,
  currency,
  timezone,
  formTriggerRef,
  onFormOpenChange,
  onCloseReconcile,
  onCloseMerge,
}: {
  formOpen: boolean
  formSession: number
  editingAccount: AccountSummary | null
  reconcilingAccount: AccountSummary | null
  mergingAccount: AccountSummary | null
  allAccounts: AccountSummary[]
  currency: string
  timezone: string | null | undefined
  formTriggerRef: RefObject<HTMLButtonElement | null>
  onFormOpenChange: (open: boolean) => void
  onCloseReconcile: () => void
  onCloseMerge: () => void
}) {
  const hasOpenedForm = useHasOpened(formOpen)
  const hasOpenedReconcile = useHasOpened(reconcilingAccount !== null)
  const hasOpenedMerge = useHasOpened(mergingAccount !== null)

  return (
    <>
      {hasOpenedForm && (
        <AccountFormDialog
          key={`${editingAccount?.id ?? "new"}-${formSession}`}
          open={formOpen}
          onOpenChange={onFormOpenChange}
          account={editingAccount}
          currency={currency || "USD"}
          timezone={timezone}
          formTrigger={formTriggerRef}
          onSaved={(message) => toast.add({ type: "success", title: message })}
        />
      )}

      {hasOpenedReconcile && (
        <ReconcileAccountDialog
          open={reconcilingAccount !== null}
          onOpenChange={(open) => {
            if (!open) onCloseReconcile()
          }}
          account={reconcilingAccount}
          timezone={timezone}
          onReconciled={(message) =>
            toast.add({ type: "success", title: message })
          }
        />
      )}

      {hasOpenedMerge && (
        <MergeAccountDialog
          open={mergingAccount !== null}
          onOpenChange={(open) => {
            if (!open) onCloseMerge()
          }}
          sourceAccount={mergingAccount}
          allAccounts={allAccounts}
          onMerged={(message) => toast.add({ type: "success", title: message })}
        />
      )}
    </>
  )
}

function useAccountsDialogState() {
  const [formOpen, setFormOpen] = useState(false)
  const [formSession, setFormSession] = useState(0)
  const [editingAccount, setEditingAccount] = useState<AccountSummary | null>(
    null
  )
  const [reconcilingAccount, setReconcilingAccount] =
    useState<AccountSummary | null>(null)
  const [mergingAccount, setMergingAccount] = useState<AccountSummary | null>(
    null
  )
  const [deletingAccount, setDeletingAccount] = useState<AccountSummary | null>(
    null
  )
  const formTriggerRef = useRef<HTMLButtonElement | null>(null)

  const openCreateAccount = useCallback((trigger: HTMLButtonElement | null) => {
    formTriggerRef.current = trigger
    setEditingAccount(null)
    setFormSession((session) => session + 1)
    setFormOpen(true)
  }, [])

  const openEditAccount = useCallback(
    (account: AccountSummary, trigger: HTMLButtonElement | null) => {
      formTriggerRef.current = trigger
      setEditingAccount(account)
      setFormSession((session) => session + 1)
      setFormOpen(true)
    },
    []
  )

  return {
    formOpen,
    setFormOpen,
    formSession,
    editingAccount,
    reconcilingAccount,
    setReconcilingAccount,
    mergingAccount,
    setMergingAccount,
    deletingAccount,
    setDeletingAccount,
    formTriggerRef,
    openCreateAccount,
    openEditAccount,
  }
}

function sortAccountsProvisionalFirst(list: AccountSummary[]) {
  return [...list].sort(
    (a, b) =>
      Number(b.status === "provisional") - Number(a.status === "provisional")
  )
}

export function AccountsView() {
  const accounts = useQuery(accountsQuery())
  const settings = useQuery(localeQuery())
  const dialogs = useAccountsDialogState()

  const accountsList = accounts.data ?? []
  const primaryCurrency = settings.data?.currency ?? ""
  const timezone = settings.data?.timezone
  const hasCurrency = Boolean(primaryCurrency)

  const sortedAccounts = useMemo(
    () => sortAccountsProvisionalFirst(accountsList),
    [accountsList]
  )

  const balanceSummary = useMemo(
    () => computeBalanceSummary(accountsList, primaryCurrency),
    [accountsList, primaryCurrency]
  )

  const { confirmMutation, deleteMutation, confirmingAccountId } =
    useAccountsMutations(accounts.data, () => dialogs.setDeletingAccount(null))

  return (
    <PageLayout
      title="Accounts"
      subtitle="Manage credit cards, debit cards, and digital wallets and reconcile
            their balances."
      actions={
        <AccountsHeaderActions
          accountCount={accountsList.length}
          hasCurrency={hasCurrency}
          timezone={timezone}
          onCreateAccount={dialogs.openCreateAccount}
        />
      }
    >
      {!settings.isPending && !hasCurrency && (
        <LocaleSetupAlert showTitle={false}>
          Configure your country and currency in Settings before adding
          accounts.
        </LocaleSetupAlert>
      )}

      {balanceSummary && <AccountsBalanceSummary summary={balanceSummary} />}

      <AccountsContent
        isPending={accounts.isPending}
        isError={accounts.isError}
        error={accounts.error}
        onRetry={() => void accounts.refetch()}
        sortedAccounts={sortedAccounts}
        hasCurrency={hasCurrency}
        timezone={timezone}
        confirmingAccountId={confirmingAccountId}
        onCreateAccount={dialogs.openCreateAccount}
        onConfirm={confirmMutation.mutate}
        onEdit={dialogs.openEditAccount}
        onReconcile={dialogs.setReconcilingAccount}
        onMerge={dialogs.setMergingAccount}
        onDelete={dialogs.setDeletingAccount}
      />

      <AccountsDialogs
        formOpen={dialogs.formOpen}
        formSession={dialogs.formSession}
        editingAccount={dialogs.editingAccount}
        reconcilingAccount={dialogs.reconcilingAccount}
        mergingAccount={dialogs.mergingAccount}
        allAccounts={accountsList}
        currency={primaryCurrency}
        timezone={timezone}
        formTriggerRef={dialogs.formTriggerRef}
        onFormOpenChange={dialogs.setFormOpen}
        onCloseReconcile={() => dialogs.setReconcilingAccount(null)}
        onCloseMerge={() => dialogs.setMergingAccount(null)}
      />

      <DeleteAccountAlertDialog
        deletingAccount={dialogs.deletingAccount}
        isPending={deleteMutation.isPending}
        isError={deleteMutation.isError}
        error={deleteMutation.error}
        failedAccountId={deleteMutation.variables}
        onClose={() => {
          dialogs.setDeletingAccount(null)
          deleteMutation.reset()
        }}
        onConfirmDelete={(accountId) => deleteMutation.mutate(accountId)}
      />
    </PageLayout>
  )
}
