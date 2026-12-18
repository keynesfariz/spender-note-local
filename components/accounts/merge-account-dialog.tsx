"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState, type SubmitEvent } from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useNumberFormat } from "@/hooks/use-number-format"
import {
  invalidateAccountRelatedQueries,
  mergeAccountsApi,
} from "@/lib/api/accounts"
import { type AccountSummary } from "@/lib/api/types.generated"
import { getErrorMessage } from "@/lib/errors"
import { formatMinorCurrency } from "@/lib/format"
import { type NumberFormatConfig } from "@/lib/number-format"

import { ACCOUNT_TYPE_LABELS } from "./account-type-labels"

function formatIdentifierCount(count: number): string {
  return count === 1 ? "1 identifier" : `${count} identifiers`
}

function getEligibleMergeTargets(
  sourceAccount: AccountSummary,
  allAccounts: AccountSummary[]
): AccountSummary[] {
  const sourceIsCredit = sourceAccount.type === "credit_card"
  return allAccounts.filter(
    (c) =>
      c.id !== sourceAccount.id &&
      c.currency === sourceAccount.currency &&
      (c.type === "credit_card") === sourceIsCredit
  )
}

function formatTargetOption(
  target: AccountSummary,
  numberFormat: NumberFormatConfig
) {
  const balanceSuffix =
    target.computed_balance_minor !== null
      ? ` · ${formatMinorCurrency(target.computed_balance_minor, target.currency, numberFormat)}`
      : " · balance unknown"
  return {
    value: target.id,
    label: `${target.name} (${ACCOUNT_TYPE_LABELS[target.type]}${balanceSuffix})`,
  }
}

function MergeSourceSummary({
  sourceAccount,
  numberFormat,
}: {
  sourceAccount: AccountSummary
  numberFormat: NumberFormatConfig
}) {
  const identifierCount = sourceAccount.identifiers?.length ?? 0
  const balanceLabel =
    sourceAccount.type === "credit_card" ? "Balance owed" : "Current balance"
  const formattedBalance =
    sourceAccount.computed_balance_minor !== null
      ? formatMinorCurrency(
          sourceAccount.computed_balance_minor,
          sourceAccount.currency,
          numberFormat
        )
      : "Balance unknown"

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/40 px-3.5 py-2.5 text-sm">
      <div className="min-w-0">
        <p className="font-medium text-foreground">{sourceAccount.name}</p>
        <p className="text-xs text-muted-foreground">
          {ACCOUNT_TYPE_LABELS[sourceAccount.type]} ·{" "}
          {formatIdentifierCount(identifierCount)}
        </p>
      </div>
      <div className="text-right">
        <p className="text-xs text-muted-foreground">{balanceLabel}</p>
        <p className="font-heading font-semibold tabular-nums">
          {formattedBalance}
        </p>
      </div>
    </div>
  )
}

function MergeWarningAlert({
  sourceAccount,
  selectedTarget,
}: {
  sourceAccount: AccountSummary
  selectedTarget: AccountSummary | null
}) {
  const identifierCount = sourceAccount.identifiers?.length ?? 0
  return (
    <Alert variant="destructive">
      <AlertTitle>This action cannot be undone.</AlertTitle>
      <AlertDescription>
        All transactions, {formatIdentifierCount(identifierCount)}, and sender
        defaults on {sourceAccount.name} will move to{" "}
        {selectedTarget?.name ?? "the destination account"}.{" "}
        {sourceAccount.name} and its reconciliation history will be permanently
        deleted.
      </AlertDescription>
    </Alert>
  )
}

function MergeDestinationSection({
  sourceAccount,
  targetItems,
  targetId,
  selectedTarget,
  hasExcludedAccounts,
  onTargetChange,
}: {
  sourceAccount: AccountSummary
  targetItems: { value: string; label: string }[]
  targetId: string
  selectedTarget: AccountSummary | null
  hasExcludedAccounts: boolean
  onTargetChange: (value: string) => void
}) {
  if (targetItems.length === 0) {
    return (
      <Alert>
        <AlertDescription>
          No eligible destination accounts. Accounts can only merge with another
          account of the same currency ({sourceAccount.currency}), and credit
          cards can only merge with other credit cards.
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <>
      <Field>
        <FieldLabel>Destination account</FieldLabel>
        <Select
          items={targetItems}
          value={targetId || null}
          onValueChange={(v) => onTargetChange(v ?? "")}
        >
          <SelectTrigger className="w-full" aria-label="Destination account">
            <SelectValue placeholder="Select destination account..." />
          </SelectTrigger>
          <SelectContent>
            {targetItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {hasExcludedAccounts && (
          <FieldDescription>
            Only same-currency accounts are shown. Credit cards can only merge
            with other credit cards.
          </FieldDescription>
        )}
      </Field>

      <MergeWarningAlert
        sourceAccount={sourceAccount}
        selectedTarget={selectedTarget}
      />
    </>
  )
}

function MergeAccountForm({
  sourceAccount,
  allAccounts,
  onClose,
  onMerged,
}: {
  sourceAccount: AccountSummary
  allAccounts: AccountSummary[]
  onClose: () => void
  onMerged?: (message: string) => void
}) {
  const queryClient = useQueryClient()
  const numberFormat = useNumberFormat()
  const [targetId, setTargetId] = useState("")
  const [formError, setFormError] = useState<string | null>(null)

  const eligibleTargets = useMemo(
    () => getEligibleMergeTargets(sourceAccount, allAccounts),
    [sourceAccount, allAccounts]
  )
  const targetItems = useMemo(
    () =>
      eligibleTargets.map((target) => formatTargetOption(target, numberFormat)),
    [eligibleTargets, numberFormat]
  )
  const selectedTarget = eligibleTargets.find((a) => a.id === targetId) ?? null
  const hasExcludedAccounts = allAccounts.length - 1 > eligibleTargets.length

  const mergeMutation = useMutation({
    mutationFn: mergeAccountsApi,
    onSuccess: () => {
      invalidateAccountRelatedQueries(queryClient)
      if (selectedTarget) {
        onMerged?.(`Merged ${sourceAccount.name} into ${selectedTarget.name}.`)
      }
      onClose()
    },
    onError: (err) => {
      setFormError(getErrorMessage(err, "Could not merge accounts."))
    },
  })

  function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    setFormError(null)
    if (!selectedTarget) {
      setFormError("Select a destination account.")
      return
    }
    mergeMutation.mutate({
      sourceAccountId: sourceAccount.id,
      targetAccountId: selectedTarget.id,
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <MergeSourceSummary
        sourceAccount={sourceAccount}
        numberFormat={numberFormat}
      />

      <MergeDestinationSection
        sourceAccount={sourceAccount}
        targetItems={targetItems}
        targetId={targetId}
        selectedTarget={selectedTarget}
        hasExcludedAccounts={hasExcludedAccounts}
        onTargetChange={setTargetId}
      />

      {formError && (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <DialogClose
          render={
            <Button
              type="button"
              variant="outline"
              disabled={mergeMutation.isPending}
            />
          }
        >
          Cancel
        </DialogClose>
        {eligibleTargets.length > 0 && (
          <Button
            type="submit"
            variant="destructive"
            disabled={mergeMutation.isPending || !selectedTarget}
          >
            {mergeMutation.isPending ? "Merging..." : "Confirm merge"}
          </Button>
        )}
      </DialogFooter>
    </form>
  )
}

export function MergeAccountDialog({
  open,
  onOpenChange,
  sourceAccount,
  allAccounts,
  onMerged,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  sourceAccount: AccountSummary | null
  allAccounts: AccountSummary[]
  onMerged?: (message: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Merge {sourceAccount?.name ?? "account"}</DialogTitle>
          <DialogDescription>
            Move all transactions and identifiers into another account and
            delete this one.
          </DialogDescription>
        </DialogHeader>

        {open && sourceAccount && (
          <MergeAccountForm
            key={sourceAccount.id}
            sourceAccount={sourceAccount}
            allAccounts={allAccounts}
            onClose={() => onOpenChange(false)}
            onMerged={onMerged}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
