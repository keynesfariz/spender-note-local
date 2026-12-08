"use client"

import { LocaleSetupAlert } from "@/components/locale/locale-setup-alert"
import { PageLayout } from "@/components/PageLayout"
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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useRef, useState } from "react"
import {
  AccountsDialogs,
  DeleteAccountAlertDialog,
} from "./accounts-view-dialogs"
import {
  AccountsBalanceSummary,
  AccountsContent,
  AccountsHeaderActions,
  computeBalanceSummary,
  sortAccountsProvisionalFirst,
} from "./accounts-view-sections"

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

function useAccountsViewData() {
  const accounts = useQuery(accountsQuery())
  const settings = useQuery(localeQuery())
  const accountsList = accounts.data ?? []
  const primaryCurrency = settings.data?.currency ?? ""
  const timezone = settings.data?.timezone
  const hasCurrency = Boolean(primaryCurrency)
  const showLocaleAlert = !settings.isPending && !hasCurrency
  const sortedAccounts = sortAccountsProvisionalFirst(accountsList)
  const balanceSummary = computeBalanceSummary(accountsList, primaryCurrency)

  return {
    accounts,
    accountsList,
    primaryCurrency,
    timezone,
    hasCurrency,
    showLocaleAlert,
    sortedAccounts,
    balanceSummary,
  }
}

export function AccountsView() {
  const {
    accounts,
    accountsList,
    primaryCurrency,
    timezone,
    hasCurrency,
    showLocaleAlert,
    sortedAccounts,
    balanceSummary,
  } = useAccountsViewData()
  const dialogs = useAccountsDialogState()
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
      {showLocaleAlert && (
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
        onCreateAccount={dialogs.openCreateAccount}
        gridProps={{
          timezone,
          confirmingAccountId,
          onConfirm: confirmMutation.mutate,
          onEdit: dialogs.openEditAccount,
          onReconcile: dialogs.setReconcilingAccount,
          onMerge: dialogs.setMergingAccount,
          onDelete: dialogs.setDeletingAccount,
        }}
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
