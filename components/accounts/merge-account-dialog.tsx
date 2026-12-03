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
import { mergeAccountsApi } from "@/lib/api/accounts"
import { type AccountSummary } from "@/lib/api/types.generated"
import { formatMinorCurrency } from "@/lib/format"

import { ACCOUNT_TYPE_LABELS } from "./account-type-labels"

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
  const queryClient = useQueryClient()
  const [targetId, setTargetId] = useState("")
  const [formError, setFormError] = useState<string | null>(null)

  const eligibleTargets = useMemo(() => {
    if (!sourceAccount) return []
    const sourceIsCredit = sourceAccount.type === "credit_card"
    return allAccounts.filter(
      (c) =>
        c.id !== sourceAccount.id &&
        c.currency === sourceAccount.currency &&
        (c.type === "credit_card") === sourceIsCredit
    )
  }, [sourceAccount, allAccounts])

  const hasExcludedAccounts =
    sourceAccount !== null && allAccounts.length - 1 > eligibleTargets.length

  const sourceId = sourceAccount?.id ?? null
  const [previous, setPrevious] = useState<{
    open: boolean
    sourceId: string | null
  }>({ open: false, sourceId: null })
  if (previous.open !== open || previous.sourceId !== sourceId) {
    setPrevious({ open, sourceId })
    if (open) {
      setTargetId("")
      setFormError(null)
    }
  }

  const selectedTarget = eligibleTargets.find((a) => a.id === targetId) ?? null

  const targetItems = useMemo(
    () =>
      eligibleTargets.map((target) => ({
        value: target.id,
        label: `${target.name} (${ACCOUNT_TYPE_LABELS[target.type]}${
          target.computed_balance_minor !== null
            ? ` · ${formatMinorCurrency(target.computed_balance_minor, target.currency)}`
            : " · balance unknown"
        })`,
      })),
    [eligibleTargets]
  )

  const mergeMutation = useMutation({
    mutationFn: mergeAccountsApi,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["accounts"] })
      void queryClient.invalidateQueries({ queryKey: ["senders"] })
      void queryClient.invalidateQueries({ queryKey: ["spending"] })
      void queryClient.invalidateQueries({ queryKey: ["transactions"] })
      void queryClient.invalidateQueries({ queryKey: ["sync-status"] })
      if (sourceAccount && selectedTarget) {
        onMerged?.(`Merged ${sourceAccount.name} into ${selectedTarget.name}.`)
      }
      onOpenChange(false)
    },
    onError: (err) => {
      setFormError(
        err instanceof Error ? err.message : "Could not merge accounts."
      )
    },
  })

  function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    setFormError(null)
    if (!sourceAccount || !selectedTarget) {
      setFormError("Select a destination account.")
      return
    }
    mergeMutation.mutate({
      sourceAccountId: sourceAccount.id,
      targetAccountId: selectedTarget.id,
    })
  }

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

        {sourceAccount && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/40 px-3.5 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="font-medium text-foreground">
                  {sourceAccount.name}
                </p>
                <p className="text-xs text-muted-foreground">
                  {ACCOUNT_TYPE_LABELS[sourceAccount.type]} ·{" "}
                  {(sourceAccount.identifiers?.length ?? 0) === 1
                    ? "1 identifier"
                    : `${sourceAccount.identifiers?.length ?? 0} identifiers`}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-muted-foreground">
                  {sourceAccount.type === "credit_card"
                    ? "Balance owed"
                    : "Current balance"}
                </p>
                <p className="font-heading font-semibold tabular-nums">
                  {sourceAccount.computed_balance_minor !== null
                    ? formatMinorCurrency(
                        sourceAccount.computed_balance_minor,
                        sourceAccount.currency
                      )
                    : "Balance unknown"}
                </p>
              </div>
            </div>

            {eligibleTargets.length === 0 ? (
              <Alert>
                <AlertDescription>
                  No eligible destination accounts. Accounts can only merge with
                  another account of the same currency ({sourceAccount.currency}
                  ), and credit cards can only merge with other credit cards.
                </AlertDescription>
              </Alert>
            ) : (
              <>
                <Field>
                  <FieldLabel>Destination account</FieldLabel>
                  <Select
                    items={targetItems}
                    value={targetId || null}
                    onValueChange={(v) => setTargetId(v ?? "")}
                  >
                    <SelectTrigger
                      className="w-full"
                      aria-label="Destination account"
                    >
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
                      Only same-currency accounts are shown. Credit cards can
                      only merge with other credit cards.
                    </FieldDescription>
                  )}
                </Field>

                <Alert variant="destructive">
                  <AlertTitle>This action cannot be undone.</AlertTitle>
                  <AlertDescription>
                    All transactions,{" "}
                    {(sourceAccount.identifiers?.length ?? 0) === 1
                      ? "1 identifier"
                      : `${sourceAccount.identifiers?.length ?? 0} identifiers`}
                    , and sender defaults on {sourceAccount.name} will move to{" "}
                    {selectedTarget?.name ?? "the destination account"}.{" "}
                    {sourceAccount.name} and its reconciliation history will be
                    permanently deleted.
                  </AlertDescription>
                </Alert>
              </>
            )}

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
        )}
      </DialogContent>
    </Dialog>
  )
}
