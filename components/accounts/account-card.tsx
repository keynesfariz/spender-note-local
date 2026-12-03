import { DetailDrawerContent } from "@/components/detail-drawer-content"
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
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Drawer, DrawerTrigger } from "@/components/ui/drawer"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { type AccountSummary } from "@/lib/api/types.generated"
import {
  formatMinorCurrency,
  formatSignedMinor,
  formatUtcInTimezone,
} from "@/lib/format"
import { cn } from "@/lib/utils"
import {
  ArrowUpRightIcon,
  CreditCardIcon,
  GitMergeIcon,
  HistoryIcon,
  LandmarkIcon,
  MoreHorizontalIcon,
  PencilIcon,
  ScaleIcon,
  Trash2Icon,
  WalletIcon,
} from "lucide-react"
import Link from "next/link"
import { useRef, useState } from "react"
import {
  AccountBillingDrawer,
  AccountReconciliationHistory,
} from "./account-billing-drawer"
import { ACCOUNT_TYPE_LABELS } from "./account-type-labels"

export function AccountCard({
  account,
  timezone,
  confirming,
  onConfirm,
  preloadAccountFormDialog,
  preloadReconcileAccountDialog,
  preloadMergeAccountDialog,
  openAccountForm,
  setReconcilingAccount,
  setMergingAccount,
  deleting,
  deleteError,
  onClearDeleteError,
  onDelete,
}: {
  account: AccountSummary
  timezone: string | null | undefined
  confirming: boolean
  onConfirm: (id: string) => void
  preloadAccountFormDialog: () => void
  preloadReconcileAccountDialog: () => void
  preloadMergeAccountDialog: () => void
  openAccountForm: (account: AccountSummary, trigger: HTMLButtonElement) => void
  setReconcilingAccount: (account: AccountSummary) => void
  setMergingAccount: (account: AccountSummary) => void
  deleting: boolean
  deleteError?: string | null
  onClearDeleteError?: () => void
  onDelete: (id: string) => void
}) {
  const [deleteOpen, setDeleteOpen] = useState(false)
  const moreButtonRef = useRef<HTMLButtonElement | null>(null)
  const AccountIcon =
    account.type === "digital_wallet"
      ? WalletIcon
      : account.type === "debit_card"
        ? LandmarkIcon
        : CreditCardIcon
  const identifiers = account.identifiers ?? []
  const transactionsHref = `/transactions?accountId=${encodeURIComponent(account.id)}`
  return (
    <Card className="min-w-0 gap-4">
      <CardHeader className="gap-2.5">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-lg",
              {
                credit_card: "bg-credit text-credit-foreground",
                debit_card: "bg-wallet text-wallet-foreground",
                digital_wallet: "bg-wallet text-wallet-foreground",
              }[account.type]
            )}
          >
            <AccountIcon className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <CardTitle className="wrap-break-word">
              <Link
                href={transactionsHref}
                aria-label={`View transactions for ${account.name}`}
                className="inline-flex items-center gap-1 transition-colors hover:text-primary"
              >
                <span>{account.name}</span>
                <ArrowUpRightIcon
                  className="size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </Link>
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              {ACCOUNT_TYPE_LABELS[account.type]}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 empty:hidden">
          {account.status === "provisional" && (
            <Badge variant="outline">Provisional</Badge>
          )}
          {account.uncounted_foreign_count > 0 && (
            <Badge variant="outline">
              {account.uncounted_foreign_count} foreign{" "}
              {account.uncounted_foreign_count === 1
                ? "transaction"
                : "transactions"}{" "}
              excluded
            </Badge>
          )}
          {account.future_transaction_count > 0 && (
            <Badge variant="destructive">
              {account.future_transaction_count} future-dated{" "}
              {account.future_transaction_count === 1
                ? "transaction"
                : "transactions"}{" "}
              excluded
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-y py-3.5">
          <div>
            {account.computed_balance_minor !== null ? (
              <>
                <p className="text-xs tracking-wide text-muted-foreground uppercase">
                  {account.type === "credit_card"
                    ? "Balance owed"
                    : "Available balance"}
                </p>
                <p className="font-heading text-2xl leading-tight font-semibold tracking-tight tabular-nums">
                  {formatMinorCurrency(
                    account.computed_balance_minor,
                    account.currency
                  )}
                </p>
              </>
            ) : (
              <>
                <p className="text-xs tracking-wide text-muted-foreground uppercase">
                  Net flow (balance unknown)
                </p>
                <p className="font-heading text-xl leading-tight font-medium tracking-tight text-muted-foreground tabular-nums">
                  {formatSignedMinor(account.net_flow_minor, account.currency)}
                </p>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Drawer swipeDirection="right">
              <DrawerTrigger
                render={
                  <Button
                    variant="ghost"
                    size="sm"
                    className="min-h-10 text-muted-foreground sm:min-h-8"
                  />
                }
                aria-label={`Reconciliation history for ${account.name}`}
              >
                <HistoryIcon className="size-3.5" aria-hidden="true" />
                <span>History</span>
              </DrawerTrigger>
              <DetailDrawerContent
                title="Reconciliation history"
                description={account.name}
              >
                <AccountReconciliationHistory
                  accountId={account.id}
                  timezone={timezone}
                />
              </DetailDrawerContent>
            </Drawer>
            {account.billing_cycle && (
              <AccountBillingDrawer
                account={account}
                cycle={account.billing_cycle}
              />
            )}
          </div>
        </div>
        <div className="space-y-1 text-xs text-muted-foreground">
          <p>
            {account.latest_reconciliation
              ? `Last reconciled ${formatUtcInTimezone(
                  account.latest_reconciliation.recorded_at_utc,
                  timezone
                )}`
              : "Not reconciled yet"}
          </p>
          {identifiers.length > 0 && (
            <p className="truncate font-mono text-xs text-muted-foreground/80">
              Matches:{" "}
              {identifiers
                .slice(0, 2)
                .map((i) => i.value)
                .join(", ")}
              {identifiers.length > 2 ? ` +${identifiers.length - 2} more` : ""}
            </p>
          )}
        </div>
      </CardContent>

      <CardFooter className="mt-auto flex flex-wrap items-center gap-2 bg-transparent pt-1 pb-4.5">
        {account.status === "provisional" && (
          <>
            <Button
              type="button"
              size="sm"
              className="min-h-10 sm:min-h-8"
              disabled={confirming}
              onClick={() => onConfirm(account.id)}
            >
              {confirming ? "Confirming..." : "Confirm"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-10 sm:min-h-8"
              onPointerEnter={preloadMergeAccountDialog}
              onFocus={preloadMergeAccountDialog}
              onClick={() => setMergingAccount(account)}
            >
              Merge into...
            </Button>
          </>
        )}
        {account.status !== "provisional" && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-10 sm:min-h-8"
            onPointerEnter={preloadReconcileAccountDialog}
            onFocus={preloadReconcileAccountDialog}
            onClick={() => setReconcilingAccount(account)}
          >
            {account.computed_balance_minor === null
              ? "Set balance"
              : "Reconcile"}
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                ref={moreButtonRef}
                type="button"
                variant="ghost"
                size="icon-sm"
                className="ml-auto min-h-10 min-w-10 sm:min-h-8 sm:min-w-8"
                aria-label={`More actions for ${account.name}`}
              />
            }
          >
            <MoreHorizontalIcon className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {account.status === "provisional" && (
              <DropdownMenuItem
                onPointerEnter={preloadReconcileAccountDialog}
                onClick={() => setReconcilingAccount(account)}
              >
                <ScaleIcon className="size-4" />
                {account.computed_balance_minor === null
                  ? "Set balance"
                  : "Reconcile"}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              onPointerEnter={preloadAccountFormDialog}
              onClick={(event) =>
                openAccountForm(
                  account,
                  moreButtonRef.current ??
                    (event.currentTarget as unknown as HTMLButtonElement)
                )
              }
            >
              <PencilIcon className="size-4" />
              Edit account
            </DropdownMenuItem>
            {account.status !== "provisional" && (
              <DropdownMenuItem
                onPointerEnter={preloadMergeAccountDialog}
                onClick={() => setMergingAccount(account)}
              >
                <GitMergeIcon className="size-4" />
                Merge into...
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={() => {
                onClearDeleteError?.()
                setDeleteOpen(true)
              }}
            >
              <Trash2Icon className="size-4" />
              Delete account
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <AlertDialog
          open={deleteOpen}
          onOpenChange={(nextOpen) => {
            setDeleteOpen(nextOpen)
            if (!nextOpen) onClearDeleteError?.()
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {account.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                This permanently deletes {account.name} and removes its
                identifiers and reconciliation history. Existing transactions
                stay in your ledger as unassigned. This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            {deleteError && (
              <Alert variant="destructive">
                <AlertDescription>{deleteError}</AlertDescription>
              </Alert>
            )}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
              <Button
                type="button"
                variant="destructive"
                disabled={deleting}
                onClick={() => onDelete(account.id)}
              >
                {deleting ? "Deleting..." : "Delete account permanently"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardFooter>
    </Card>
  )
}
