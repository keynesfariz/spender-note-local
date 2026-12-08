"use client"

import { useHasOpened } from "@/hooks/use-has-opened"
import dynamic from "next/dynamic"
import { type RefObject } from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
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
import { toast } from "@/components/ui/toast"
import { type AccountSummary } from "@/lib/api/types.generated"
import { getErrorMessage } from "@/lib/errors"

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

function notifySuccess(title: string) {
  toast.add({ type: "success", title })
}

function closeOnDismiss(onClose: () => void) {
  return (open: boolean) => {
    if (!open) onClose()
  }
}

export function DeleteAccountAlertDialog({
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
  const accountName = deletingAccount?.name
  const showError = isError && failedAccountId === deletingAccount?.id

  return (
    <AlertDialog
      open={deletingAccount !== null}
      onOpenChange={closeOnDismiss(onClose)}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {accountName}?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently deletes {accountName} and removes its identifiers
            and reconciliation history. Existing transactions stay in your
            ledger as unassigned. This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {showError && (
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

function AccountFormDialogHost({
  open,
  session,
  editingAccount,
  currency,
  timezone,
  formTriggerRef,
  onOpenChange,
}: {
  open: boolean
  session: number
  editingAccount: AccountSummary | null
  currency: string
  timezone: string | null | undefined
  formTriggerRef: RefObject<HTMLButtonElement | null>
  onOpenChange: (open: boolean) => void
}) {
  const hasOpened = useHasOpened(open)
  if (!hasOpened) return null

  return (
    <AccountFormDialog
      key={`${editingAccount?.id ?? "new"}-${session}`}
      open={open}
      onOpenChange={onOpenChange}
      account={editingAccount}
      currency={currency || "USD"}
      timezone={timezone}
      formTrigger={formTriggerRef}
      onSaved={notifySuccess}
    />
  )
}

export function AccountsDialogs({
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
  const hasOpenedReconcile = useHasOpened(reconcilingAccount !== null)
  const hasOpenedMerge = useHasOpened(mergingAccount !== null)

  return (
    <>
      <AccountFormDialogHost
        open={formOpen}
        session={formSession}
        editingAccount={editingAccount}
        currency={currency}
        timezone={timezone}
        formTriggerRef={formTriggerRef}
        onOpenChange={onFormOpenChange}
      />

      {hasOpenedReconcile && (
        <ReconcileAccountDialog
          open={reconcilingAccount !== null}
          onOpenChange={closeOnDismiss(onCloseReconcile)}
          account={reconcilingAccount}
          timezone={timezone}
          onReconciled={notifySuccess}
        />
      )}

      {hasOpenedMerge && (
        <MergeAccountDialog
          open={mergingAccount !== null}
          onOpenChange={closeOnDismiss(onCloseMerge)}
          sourceAccount={mergingAccount}
          allAccounts={allAccounts}
          onMerged={notifySuccess}
        />
      )}
    </>
  )
}
