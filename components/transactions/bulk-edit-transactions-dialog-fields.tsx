"use client"

import { useId, useMemo } from "react"

import { DynamicIcon } from "@/components/dynamic-icon"
import { TransactionAccountSelect } from "@/components/transactions/transaction-account-select"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { AccountOption, CategorySummary } from "@/lib/api/types.generated"
import {
  buildCategoryIconMap,
  buildCategorySelectOptions,
} from "@/lib/categories"
import {
  BULK_EDIT_NO_CHANGE_ACCOUNT,
  BULK_EDIT_NO_CHANGE_CATEGORY,
  buildBulkEditSummary,
  canSyncBulkEditTags,
  formatBulkEditCount,
  hasBulkEditChanges,
  isBulkEditTagsDirty,
  type BulkEditDraftState,
  type BulkEditEligibility,
  type BulkEditInitialState,
} from "@/lib/transaction-bulk-edit"
import { UNASSIGNED_ACCOUNT } from "@/lib/transaction-draft"

import { resolveAccountName } from "./bulk-edit-dialog-helpers"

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
    accountName: resolveAccountName(accounts, state.accountValue),
    categoryLabel: state.categoryValue,
  })
  return (
    <Alert>
      <AlertTitle>Will update {formatBulkEditCount(selectedCount)}</AlertTitle>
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
  const id = useId()
  const icons = useMemo(() => buildCategoryIconMap(categories), [categories])
  const options = useMemo(
    () => [
      { value: BULK_EDIT_NO_CHANGE_CATEGORY, label: initial.categoryLabel },
      ...buildCategorySelectOptions(
        categories,
        state.categoryDirty ? state.categoryValue : undefined
      ),
    ],
    [
      categories,
      initial.categoryLabel,
      state.categoryDirty,
      state.categoryValue,
    ]
  )
  return (
    <Field>
      <FieldLabel htmlFor={id}>Category</FieldLabel>
      <Select
        items={options}
        value={state.categoryValue}
        onValueChange={(next) =>
          onCategoryChange(next ?? BULK_EDIT_NO_CHANGE_CATEGORY)
        }
      >
        <SelectTrigger id={id} className="w-full">
          <DynamicIcon
            name={icons.get(state.categoryValue)}
            className="size-4 text-muted-foreground"
          />
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              <span className="flex items-center gap-2">
                <DynamicIcon
                  name={icons.get(option.value)}
                  className="size-4 text-muted-foreground"
                />
                <span>{option.label}</span>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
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
      <span>Apply these tags to all {formatBulkEditCount(selectedCount)}</span>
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
        Mark selected as reviewed ({formatBulkEditCount(selectedCount)})
      </span>
    </label>
  )
}
