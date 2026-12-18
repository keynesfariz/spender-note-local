import { DetailDrawerContent } from "@/components/detail-drawer-content"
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
import {
  type AccountSummary,
  type AccountType,
} from "@/lib/api/types.generated"
import type { NumberFormatConfig } from "@/lib/number-format"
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
import { useRef } from "react"
import {
  AccountBillingDrawer,
  AccountReconciliationHistory,
} from "./account-billing-drawer"
import { ACCOUNT_TYPE_LABELS } from "./account-type-labels"
import {
  preloadAccountFormDialog,
  preloadMergeAccountDialog,
  preloadReconcileAccountDialog,
} from "./preload-account-dialogs"

const ACCOUNT_TYPE_ICON: Record<AccountType, typeof CreditCardIcon> = {
  credit_card: CreditCardIcon,
  debit_card: LandmarkIcon,
  digital_wallet: WalletIcon,
}

const ACCOUNT_TYPE_BADGE_CLASS: Record<AccountType, string> = {
  credit_card: "bg-credit text-credit-foreground",
  debit_card: "bg-wallet text-wallet-foreground",
  digital_wallet: "bg-wallet text-wallet-foreground",
}

function pluralizeTransaction(count: number) {
  return count === 1 ? "transaction" : "transactions"
}

function AccountCardBadges({ account }: { account: AccountSummary }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 empty:hidden">
      {account.status === "provisional" && (
        <Badge variant="outline">Provisional</Badge>
      )}
      {account.uncounted_foreign_count > 0 && (
        <Badge variant="outline">
          {account.uncounted_foreign_count} foreign{" "}
          {pluralizeTransaction(account.uncounted_foreign_count)} excluded
        </Badge>
      )}
      {account.future_transaction_count > 0 && (
        <Badge variant="destructive">
          {account.future_transaction_count} future-dated{" "}
          {pluralizeTransaction(account.future_transaction_count)} excluded
        </Badge>
      )}
    </div>
  )
}

function AccountCardBalance({
  account,
  timezone,
  numberFormat,
}: {
  account: AccountSummary
  timezone: string | null | undefined
  numberFormat: NumberFormatConfig
}) {
  const hasKnownBalance = account.computed_balance_minor !== null
  const balanceLabel =
    account.type === "credit_card" ? "Balance owed" : "Available balance"

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-y py-2.5">
      <div>
        {hasKnownBalance ? (
          <>
            <p className="text-xs tracking-wide text-muted-foreground uppercase">
              {balanceLabel}
            </p>
            <p className="font-heading text-2xl leading-tight font-semibold tracking-tight tabular-nums">
              {formatMinorCurrency(
                account.computed_balance_minor!,
                account.currency,
                numberFormat
              )}
            </p>
          </>
        ) : (
          <>
            <p className="text-xs tracking-wide text-muted-foreground uppercase">
              Net flow (balance unknown)
            </p>
            <p className="font-heading text-xl leading-tight font-medium tracking-tight text-muted-foreground tabular-nums">
              {formatSignedMinor(
                account.net_flow_minor,
                account.currency,
                numberFormat
              )}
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
  )
}

function AccountCardActions({
  account,
  confirming,
  onConfirm,
  onEdit,
  onReconcile,
  onMerge,
  onDelete,
}: {
  account: AccountSummary
  confirming: boolean
  onConfirm: (id: string) => void
  onEdit: (account: AccountSummary, trigger: HTMLButtonElement | null) => void
  onReconcile: (account: AccountSummary) => void
  onMerge: (account: AccountSummary) => void
  onDelete: (account: AccountSummary) => void
}) {
  const moreButtonRef = useRef<HTMLButtonElement | null>(null)
  const isProvisional = account.status === "provisional"
  const reconcileLabel =
    account.computed_balance_minor === null ? "Set balance" : "Reconcile"

  return (
    <CardFooter className="mt-auto flex flex-wrap items-center gap-2 bg-transparent pt-1 pb-4.5">
      {isProvisional ? (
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
            onClick={() => onMerge(account)}
          >
            Merge into...
          </Button>
        </>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-10 sm:min-h-8"
          onPointerEnter={preloadReconcileAccountDialog}
          onFocus={preloadReconcileAccountDialog}
          onClick={() => onReconcile(account)}
        >
          {reconcileLabel}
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
          {isProvisional && (
            <DropdownMenuItem
              onPointerEnter={preloadReconcileAccountDialog}
              onClick={() => onReconcile(account)}
            >
              <ScaleIcon className="size-4" />
              {reconcileLabel}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onPointerEnter={preloadAccountFormDialog}
            onClick={(event) =>
              onEdit(
                account,
                moreButtonRef.current ??
                  (event.currentTarget as unknown as HTMLButtonElement)
              )
            }
          >
            <PencilIcon className="size-4" />
            Edit account
          </DropdownMenuItem>
          {!isProvisional && (
            <DropdownMenuItem
              onPointerEnter={preloadMergeAccountDialog}
              onClick={() => onMerge(account)}
            >
              <GitMergeIcon className="size-4" />
              Merge into...
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={() => onDelete(account)}
          >
            <Trash2Icon className="size-4" />
            Delete account
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </CardFooter>
  )
}

export function AccountCard({
  account,
  timezone,
  confirming,
  onConfirm,
  onEdit,
  onReconcile,
  onMerge,
  onDelete,
  numberFormat,
}: {
  account: AccountSummary
  timezone: string | null | undefined
  numberFormat: NumberFormatConfig
  confirming: boolean
  onConfirm: (id: string) => void
  onEdit: (account: AccountSummary, trigger: HTMLButtonElement | null) => void
  onReconcile: (account: AccountSummary) => void
  onMerge: (account: AccountSummary) => void
  onDelete: (account: AccountSummary) => void
}) {
  const AccountIcon = ACCOUNT_TYPE_ICON[account.type]
  const identifiers = account.identifiers ?? []
  const transactionsHref = `/transactions?accountId=${encodeURIComponent(account.id)}`

  return (
    <Card className="min-w-0 gap-4">
      <CardHeader className="gap-2.5">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-lg",
              ACCOUNT_TYPE_BADGE_CLASS[account.type]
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
        <AccountCardBadges account={account} />
      </CardHeader>

      <CardContent className="space-y-2">
        <AccountCardBalance
          account={account}
          timezone={timezone}
          numberFormat={numberFormat}
        />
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

      <AccountCardActions
        account={account}
        confirming={confirming}
        onConfirm={onConfirm}
        onEdit={onEdit}
        onReconcile={onReconcile}
        onMerge={onMerge}
        onDelete={onDelete}
      />
    </Card>
  )
}
