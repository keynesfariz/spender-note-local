"use client"

import { CategoryField } from "@/components/categories/category-field"
import { TransactionAccountSelect } from "@/components/transactions/transaction-account-select"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel } from "@/components/ui/field"
import { findAccountById } from "@/lib/account-options"
import type { AccountOption, CategorySummary } from "@/lib/api/types.generated"
import { formatTxCount } from "@/lib/format"
import {
  BULK_EDIT_NO_CHANGE_ACCOUNT,
  BULK_EDIT_NO_CHANGE_CATEGORY,
  buildBulkEditSummary,
  canSyncBulkEditTags,
  hasBulkEditChanges,
  isBulkEditTagsDirty,
  type BulkEditDraftState,
  type BulkEditEligibility,
  type BulkEditInitialState,
} from "@/lib/transaction-bulk-edit"
import { UNASSIGNED_ACCOUNT } from "@/lib/transaction-draft"

export function BulkEditSummaryBanner({
  state,
  accounts,
  selectedCount,
}: {
  state: BulkEditDraftState
  accounts: readonly AccountOption[]
  selectedCount: number
}) {
  if (!hasBulkEditChanges(state)) return null
  const lines = buildBulkEditSummary(state, selectedCount, {
    accountName: findAccountById(accounts, state.accountValue)?.name ?? null,
    categoryLabel: state.categoryValue,
  })
  return (
    <Alert>
      <AlertTitle>Will update {formatTxCount(selectedCount)}</AlertTitle>
      <AlertDescription>
        <ul className="list-disc ps-4">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  )
}

export function BulkEditAccountField({
  state,
  initial,
  eligibility,
  accounts,
  onAccountChange,
}: {
  state: BulkEditDraftState
  initial: BulkEditInitialState
  eligibility: BulkEditEligibility
  accounts: AccountOption[]
  onAccountChange: (value: string) => void
}) {
  return (
    <Field>
      <FieldLabel>Account</FieldLabel>
      <TransactionAccountSelect
        accounts={accounts}
        value={state.accountValue}
        onValueChange={onAccountChange}
        noChange={{
          value: BULK_EDIT_NO_CHANGE_ACCOUNT,
          label: initial.accountLabel,
        }}
        unassigned={
          eligibility.hideUnassigned
            ? null
            : { value: UNASSIGNED_ACCOUNT, label: "Unassigned" }
        }
        requiredCurrency={eligibility.requiredCurrency}
        disabled={eligibility.accountDisabled}
        ariaLabel="Account"
      />
      {eligibility.accountLockedReason ? (
        <p className="text-xs text-muted-foreground">
          {eligibility.accountLockedReason}
        </p>
      ) : null}
    </Field>
  )
}

export function BulkEditCategoryField({
  state,
  initial,
  categories,
  onCategoryChange,
}: {
  state: BulkEditDraftState
  initial: BulkEditInitialState
  categories: CategorySummary[] | undefined
  onCategoryChange: (value: string) => void
}) {
  return (
    <CategoryField
      categories={categories}
      value={state.categoryValue}
      onChange={onCategoryChange}
      leadingOption={{
        value: BULK_EDIT_NO_CHANGE_CATEGORY,
        label: initial.categoryLabel,
      }}
      fallbackValue={BULK_EDIT_NO_CHANGE_CATEGORY}
    />
  )
}

export function BulkEditSyncTagsToggle({
  state,
  initial,
  selectedCount,
  onToggle,
}: {
  state: BulkEditDraftState
  initial: BulkEditInitialState
  selectedCount: number
  onToggle: () => void
}) {
  if (!canSyncBulkEditTags(state, initial.hasDifferingTags)) return null
  return (
    <label className="flex items-center gap-2 text-sm">
      <Checkbox checked={state.syncTags} onCheckedChange={onToggle} />
      <span>Apply these tags to all {formatTxCount(selectedCount)}</span>
    </label>
  )
}

export function BulkEditResetTagsButton({
  state,
  onReset,
}: {
  state: BulkEditDraftState
  onReset: () => void
}) {
  if (!isBulkEditTagsDirty(state)) return null
  return (
    <Button type="button" variant="ghost" size="sm" onClick={onReset}>
      Reset to no change
    </Button>
  )
}

export function BulkEditMarkReviewedToggle({
  state,
  selectedCount,
  onChange,
}: {
  state: BulkEditDraftState
  selectedCount: number
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <Checkbox
        checked={state.markReviewed}
        onCheckedChange={(checked) => onChange(Boolean(checked))}
      />
      <span>
        Mark selected as reviewed ({formatTxCount(selectedCount)})
      </span>
    </label>
  )
}
