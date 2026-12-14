import type {
  AccountOption,
  TransactionListItem,
  TransactionTagItem,
} from "./api/types.generated"
import { filterAccountsByCurrency } from "./account-options"
import { UNASSIGNED_ACCOUNT } from "./transaction-draft"

export const BULK_EDIT_NO_CHANGE_ACCOUNT = "__no_change_account__"
export const BULK_EDIT_NO_CHANGE_CATEGORY = "__no_change_category__"

export type BulkEditSelectedRow = Pick<
  TransactionListItem,
  | "id"
  | "kind"
  | "currency"
  | "account_id"
  | "account_name"
  | "category"
  | "reviewed"
  | "tags"
>

export type BulkEditEligibility = {
  canBulkEdit: boolean
  blockedByTransfer: boolean
  blockedReason: string | null
  accountLockedReason: string | null
  accountDisabled: boolean
  requiredCurrency: string | null
  hideUnassigned: boolean
}

export type BulkEditInitialState = {
  accountLabel: string
  categoryLabel: string
  initialTagIds: string[]
  fallbackTagOptions: TransactionTagItem[]
  hasDifferingTags: boolean
  hasUnreviewed: boolean
}

export type BulkEditDraftState = {
  accountValue: string
  accountDirty: boolean
  categoryValue: string
  categoryDirty: boolean
  selectedTagIds: string[]
  initialTagIds: string[]
  tagsEdited: boolean
  syncTags: boolean
  markReviewed: boolean
}

export type BulkEditPayload = {
  transactionIds: string[]
  account_id?: string | null
  category?: string
  tag_ids?: string[]
  markReviewed?: boolean
}

export type BulkEditSummaryLookups = {
  accountName?: string | null
  categoryLabel?: string | null
}

function buildEligibility(
  overrides: Partial<BulkEditEligibility>
): BulkEditEligibility {
  return {
    canBulkEdit: true,
    blockedByTransfer: false,
    blockedReason: null,
    accountLockedReason: null,
    accountDisabled: false,
    requiredCurrency: null,
    hideUnassigned: false,
    ...overrides,
  }
}

function distinctIncomeCurrencies(
  selected: readonly BulkEditSelectedRow[]
): string[] {
  return [
    ...new Set(
      selected
        .filter((tx) => tx.kind === "income")
        .map((tx) => tx.currency)
    ),
  ]
}

function singleIncomeCurrencyReason(
  accounts: readonly AccountOption[],
  currency: string
): string | null {
  return filterAccountsByCurrency(accounts, currency).length > 0
    ? null
    : `No ${currency} account is available for the selected income.`
}

function getIncomeAccountRestriction(
  selected: readonly BulkEditSelectedRow[],
  accounts: readonly AccountOption[]
): BulkEditEligibility {
  const currencies = distinctIncomeCurrencies(selected)
  if (currencies.length === 0) return buildEligibility({})
  if (currencies.length > 1) {
    return buildEligibility({
      hideUnassigned: true,
      accountDisabled: true,
      accountLockedReason:
        "Selected income rows use mixed currencies, so Account cannot be changed in bulk.",
    })
  }
  const [currency] = currencies
  const accountLockedReason = singleIncomeCurrencyReason(accounts, currency)
  return buildEligibility({
    hideUnassigned: true,
    requiredCurrency: currency,
    accountLockedReason,
    accountDisabled: accountLockedReason !== null,
  })
}

export function getBulkEditEligibility(
  selected: readonly BulkEditSelectedRow[],
  accounts: readonly AccountOption[]
): BulkEditEligibility {
  if (selected.length === 0) {
    return buildEligibility({
      canBulkEdit: false,
      blockedReason: "Select at least one transaction to bulk edit.",
    })
  }
  if (selected.some((tx) => tx.kind === "transfer")) {
    return buildEligibility({
      canBulkEdit: false,
      blockedByTransfer: true,
      blockedReason: "Bulk edit is unavailable when transfers are selected.",
    })
  }
  return getIncomeAccountRestriction(selected, accounts)
}

function isSharedValue<T>(values: readonly T[]): boolean {
  if (values.length === 0) return false
  return values.every((value) => value === values[0])
}

function sharedAccountLabel(selected: readonly BulkEditSelectedRow[]): string {
  if (!isSharedValue(selected.map((tx) => tx.account_id))) {
    return "No change (Mixed)"
  }
  const first = selected[0]
  if (first.account_id === null) return "No change (Unassigned)"
  return first.account_name
    ? `No change (${first.account_name})`
    : "No change (Mixed)"
}

function sharedCategoryLabel(selected: readonly BulkEditSelectedRow[]): string {
  if (!isSharedValue(selected.map((tx) => tx.category))) {
    return "No change (Mixed)"
  }
  return `No change (${selected[0].category})`
}

function buildTagUnion(selected: readonly BulkEditSelectedRow[]): string[] {
  const seen = new Set<string>()
  const union: string[] = []
  for (const tx of selected) {
    for (const tag of tx.tags) {
      if (!seen.has(tag.id)) {
        seen.add(tag.id)
        union.push(tag.id)
      }
    }
  }
  return union
}

function buildFallbackTagOptions(
  selected: readonly BulkEditSelectedRow[]
): TransactionTagItem[] {
  const seen = new Set<string>()
  const options: TransactionTagItem[] = []
  for (const tx of selected) {
    for (const tag of tx.tags) {
      if (!seen.has(tag.id)) {
        seen.add(tag.id)
        options.push({ id: tag.id, name: tag.name })
      }
    }
  }
  return options
}

function sortedTagIdKey(tags: readonly TransactionTagItem[]): string {
  return tags
    .map((tag) => tag.id)
    .sort()
    .join(",")
}

function computeHasDifferingTags(
  selected: readonly BulkEditSelectedRow[]
): boolean {
  if (selected.length <= 1) return false
  const firstKey = sortedTagIdKey(selected[0].tags)
  return selected.some((tx) => sortedTagIdKey(tx.tags) !== firstKey)
}

export function deriveBulkEditInitialState(
  selected: readonly BulkEditSelectedRow[]
): BulkEditInitialState {
  return {
    accountLabel: sharedAccountLabel(selected),
    categoryLabel: sharedCategoryLabel(selected),
    initialTagIds: buildTagUnion(selected),
    fallbackTagOptions: buildFallbackTagOptions(selected),
    hasDifferingTags: computeHasDifferingTags(selected),
    hasUnreviewed: selected.some((tx) => tx.reviewed === 0),
  }
}

export function createBulkEditDraftState(
  selected: readonly BulkEditSelectedRow[]
): BulkEditDraftState {
  const initialTagIds = buildTagUnion(selected)
  return {
    accountValue: BULK_EDIT_NO_CHANGE_ACCOUNT,
    accountDirty: false,
    categoryValue: BULK_EDIT_NO_CHANGE_CATEGORY,
    categoryDirty: false,
    selectedTagIds: [...initialTagIds],
    initialTagIds,
    tagsEdited: false,
    syncTags: false,
    markReviewed: false,
  }
}

export function setBulkEditAccount(
  state: BulkEditDraftState,
  value: string
): BulkEditDraftState {
  return {
    ...state,
    accountValue: value,
    accountDirty: value !== BULK_EDIT_NO_CHANGE_ACCOUNT,
  }
}

export function setBulkEditCategory(
  state: BulkEditDraftState,
  value: string
): BulkEditDraftState {
  return {
    ...state,
    categoryValue: value,
    categoryDirty: value !== BULK_EDIT_NO_CHANGE_CATEGORY,
  }
}

export function setBulkEditTags(
  state: BulkEditDraftState,
  tagIds: readonly string[]
): BulkEditDraftState {
  return { ...state, selectedTagIds: [...tagIds], tagsEdited: true }
}

export function toggleBulkEditSyncTags(
  state: BulkEditDraftState
): BulkEditDraftState {
  return { ...state, syncTags: !state.syncTags }
}

export function resetBulkEditTags(
  state: BulkEditDraftState
): BulkEditDraftState {
  return {
    ...state,
    selectedTagIds: [...state.initialTagIds],
    tagsEdited: false,
    syncTags: false,
  }
}

export function setBulkEditMarkReviewed(
  state: BulkEditDraftState,
  checked: boolean
): BulkEditDraftState {
  return { ...state, markReviewed: checked }
}

export function isBulkEditTagsDirty(state: BulkEditDraftState): boolean {
  return state.tagsEdited || state.syncTags
}

export function canSyncBulkEditTags(
  state: BulkEditDraftState,
  hasDifferingTags: boolean
): boolean {
  return hasDifferingTags && !state.tagsEdited
}

export function hasBulkEditChanges(state: BulkEditDraftState): boolean {
  return (
    state.accountDirty ||
    state.categoryDirty ||
    isBulkEditTagsDirty(state) ||
    state.markReviewed
  )
}

function accountPayloadFields(
  state: BulkEditDraftState
): Pick<BulkEditPayload, "account_id"> {
  if (!state.accountDirty) return {}
  return {
    account_id:
      state.accountValue === UNASSIGNED_ACCOUNT ? null : state.accountValue,
  }
}

function categoryPayloadFields(
  state: BulkEditDraftState
): Pick<BulkEditPayload, "category"> {
  return state.categoryDirty ? { category: state.categoryValue } : {}
}

function tagPayloadFields(
  state: BulkEditDraftState
): Pick<BulkEditPayload, "tag_ids"> {
  return isBulkEditTagsDirty(state)
    ? { tag_ids: [...state.selectedTagIds] }
    : {}
}

function reviewedPayloadFields(
  state: BulkEditDraftState
): Pick<BulkEditPayload, "markReviewed"> {
  return state.markReviewed ? { markReviewed: true } : {}
}

export function buildBulkEditPayload(
  state: BulkEditDraftState,
  selectedIds: readonly string[]
): BulkEditPayload | null {
  if (!hasBulkEditChanges(state)) return null
  return {
    transactionIds: [...selectedIds],
    ...accountPayloadFields(state),
    ...categoryPayloadFields(state),
    ...tagPayloadFields(state),
    ...reviewedPayloadFields(state),
  }
}

export function formatBulkEditCount(count: number): string {
  return `${count} ${count === 1 ? "transaction" : "transactions"}`
}

function formatBulkEditTagCount(count: number): string {
  return `${count} ${count === 1 ? "tag" : "tags"}`
}

function resolveAccountSummaryLabel(
  state: BulkEditDraftState,
  lookups: BulkEditSummaryLookups
): string {
  if (state.accountValue === UNASSIGNED_ACCOUNT) return "Unassigned"
  return lookups.accountName ?? "Unknown account"
}

function accountSummaryLine(
  state: BulkEditDraftState,
  lookups: BulkEditSummaryLookups
): string | null {
  return state.accountDirty
    ? `Account → ${resolveAccountSummaryLabel(state, lookups)}`
    : null
}

function categorySummaryLine(
  state: BulkEditDraftState,
  lookups: BulkEditSummaryLookups
): string | null {
  return state.categoryDirty
    ? `Category → ${lookups.categoryLabel ?? state.categoryValue}`
    : null
}

function tagsSummaryLine(
  state: BulkEditDraftState,
  selectedCount: number
): string | null {
  if (!isBulkEditTagsDirty(state)) return null
  if (state.selectedTagIds.length === 0) return "Tags → clear all tags"
  return `Tags → replace across ${formatBulkEditCount(selectedCount)} (${formatBulkEditTagCount(state.selectedTagIds.length)})`
}

function reviewedSummaryLine(
  state: BulkEditDraftState,
  selectedCount: number
): string | null {
  return state.markReviewed
    ? `Mark ${formatBulkEditCount(selectedCount)} as reviewed`
    : null
}

export function buildBulkEditSummary(
  state: BulkEditDraftState,
  selectedCount: number,
  lookups: BulkEditSummaryLookups
): string[] {
  const lines = [
    accountSummaryLine(state, lookups),
    categorySummaryLine(state, lookups),
    tagsSummaryLine(state, selectedCount),
    reviewedSummaryLine(state, selectedCount),
  ]
  return lines.filter((line): line is string => line !== null)
}
