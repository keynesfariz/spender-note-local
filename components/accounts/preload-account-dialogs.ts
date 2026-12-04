export function preloadAccountFormDialog() {
  void import("@/components/accounts/account-form-dialog").catch(() => {})
}

export function preloadReconcileAccountDialog() {
  void import("@/components/accounts/reconcile-account-dialog").catch(() => {})
}

export function preloadMergeAccountDialog() {
  void import("@/components/accounts/merge-account-dialog").catch(() => {})
}
