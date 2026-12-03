import { type AccountSummary } from "@/lib/api/types.generated"
import { create } from "zustand"

export function preloadAccountFormDialog() {
  void import("@/components/accounts/account-form-dialog").catch(() => {})
}

export function preloadReconcileAccountDialog() {
  void import("@/components/accounts/reconcile-account-dialog").catch(() => {})
}

export function preloadMergeAccountDialog() {
  void import("@/components/accounts/merge-account-dialog").catch(() => {})
}

export const accountsFormTriggerRef: { current: HTMLButtonElement | null } = {
  current: null,
}

type AccountsUIState = {
  formOpen: boolean
  editingAccount: AccountSummary | null
  reconcilingAccount: AccountSummary | null
  mergingAccount: AccountSummary | null
  deletingAccount: AccountSummary | null

  openCreateAccount: (trigger: HTMLButtonElement | null) => void
  openEditAccount: (
    account: AccountSummary,
    trigger: HTMLButtonElement | null
  ) => void
  setFormOpen: (open: boolean) => void
  setReconcilingAccount: (account: AccountSummary | null) => void
  setMergingAccount: (account: AccountSummary | null) => void
  setDeletingAccount: (account: AccountSummary | null) => void
  resetAccountsUI: () => void
}

export const useAccountsUIStore = create<AccountsUIState>((set) => ({
  formOpen: false,
  editingAccount: null,
  reconcilingAccount: null,
  mergingAccount: null,
  deletingAccount: null,

  openCreateAccount: (trigger) => {
    accountsFormTriggerRef.current = trigger
    set({
      formOpen: true,
      editingAccount: null,
    })
  },

  openEditAccount: (account, trigger) => {
    accountsFormTriggerRef.current = trigger
    set({
      formOpen: true,
      editingAccount: account,
    })
  },

  setFormOpen: (open) => set({ formOpen: open }),

  setReconcilingAccount: (account) => set({ reconcilingAccount: account }),

  setMergingAccount: (account) => set({ mergingAccount: account }),

  setDeletingAccount: (account) => set({ deletingAccount: account }),

  resetAccountsUI: () => {
    accountsFormTriggerRef.current = null
    set({
      formOpen: false,
      editingAccount: null,
      reconcilingAccount: null,
      mergingAccount: null,
      deletingAccount: null,
    })
  },
}))
