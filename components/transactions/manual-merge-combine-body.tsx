"use client"

import { isRemarkUserEdited } from "./manual-merge-helpers"
import { useQuery } from "@tanstack/react-query"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { MagicEnrichControl } from "@/components/transactions/magic-enrich"
import {
  TransactionForm,
  TransactionFormFields,
  UNASSIGNED_ACCOUNT,
} from "@/components/transactions/transaction-form"
import { type useTransactionDraft } from "@/hooks/use-transaction-draft"
import { categoriesQuery } from "@/lib/api/categories"
import { tagsQuery } from "@/lib/api/tags"
import {
  type AccountOption,
  type TransactionListItem,
} from "@/lib/api/types.generated"
import { formatMinorCurrency } from "@/lib/format"
import { normalizeAccountId } from "@/lib/transaction-draft"

function CombineTotalBanner({
  transactionCount,
  summedAmount,
  sharedCurrency,
  hasSourceEmails,
  isEnriching,
  disabled,
  magicStatus,
  onMagicEnrich,
}: {
  transactionCount: number
  summedAmount: number
  sharedCurrency: string
  hasSourceEmails: boolean
  isEnriching: boolean
  disabled: boolean
  magicStatus: string | null
  onMagicEnrich: () => void
}) {
  return (
    <div className="-mx-6 flex flex-wrap items-center justify-between gap-3 border-b bg-summary px-6 py-3.5">
      <div>
        <p className="text-xs text-muted-foreground">
          Combined total ({transactionCount} transactions)
        </p>
        <p className="font-heading text-2xl font-semibold tracking-tight text-foreground tabular-nums">
          {formatMinorCurrency(summedAmount, sharedCurrency)}
        </p>
      </div>
      {hasSourceEmails && (
        <MagicEnrichControl
          isEnriching={isEnriching}
          disabled={disabled}
          onClick={onMagicEnrich}
          description="Fill remark, category, tags, date, time, and note from attached emails."
          statusMessage={magicStatus}
        />
      )}
    </div>
  )
}

function getMissingAccountLabel(
  transactions: readonly TransactionListItem[],
  accountId: string
): string | null {
  return (
    transactions.find((tx) => tx.account_id === accountId)?.account_name ??
    null
  )
}

function AccountMismatchNotice() {
  return (
    <Alert>
      <AlertDescription>
        These transactions are on different accounts. Choose the surviving
        account for the combined transaction.
      </AlertDescription>
    </Alert>
  )
}

function CombineAccountMismatch({
  accountsDiffer,
}: {
  accountsDiffer: boolean
}) {
  return accountsDiffer ? <AccountMismatchNotice /> : null
}

function resolveDraftAccountId(
  draft: ReturnType<typeof useTransactionDraft>["draft"]
): string {
  return draft.accountId ?? UNASSIGNED_ACCOUNT
}

function resolveTagPickerKey(selectionKey: string | null): string | undefined {
  return selectionKey ?? undefined
}

function buildCombineFieldHandlers(
  primaryTransaction: TransactionListItem | undefined,
  editDraft: ReturnType<typeof useTransactionDraft>["edit"]
) {
  return {
    onRemarkChange: (value: string) =>
      editDraft("remark", {
        remark: value,
        remarkUserEdited: isRemarkUserEdited(primaryTransaction, value),
      }),
    onCategoryChange: (value: string) =>
      editDraft("category", { category: value }),
    onAccountChange: (value: string) =>
      editDraft("account", {
        accountId: normalizeAccountId(value),
      }),
    onDateChange: (value: string) => editDraft("date", { date: value }),
    onTimeChange: (value: string) => editDraft("date", { time: value }),
  }
}

function getRemarkError(remark: string): string | null {
  return remark.trim() ? null : "Remark is required."
}

export type CombineTransactionsBodyProps = {
  transactions: TransactionListItem[]
  summedAmount: number
  sharedCurrency: string
  hasSourceEmails: boolean
  accounts: AccountOption[]
  accountsDiffer: boolean
  primaryTransaction: TransactionListItem | undefined
  selectionKey: string | null
  draft: ReturnType<typeof useTransactionDraft>["draft"]
  isEnriching: boolean
  isPending: boolean
  editDraft: ReturnType<typeof useTransactionDraft>["edit"]
  onSelectedTagIdsChange: ReturnType<
    typeof useTransactionDraft
  >["onSelectedTagIdsChange"]
  onDraftTagNamesChange: ReturnType<
    typeof useTransactionDraft
  >["onDraftTagNamesChange"]
  setTagCreatePending: ReturnType<
    typeof useTransactionDraft
  >["setTagCreatePending"]
  onMagicEnrich: () => void
}

export function CombineTransactionsBody({
  transactions,
  summedAmount,
  sharedCurrency,
  hasSourceEmails,
  accounts,
  accountsDiffer,
  primaryTransaction,
  selectionKey,
  draft,
  isEnriching,
  isPending,
  editDraft,
  onSelectedTagIdsChange,
  onDraftTagNamesChange,
  setTagCreatePending,
  onMagicEnrich,
}: CombineTransactionsBodyProps) {
  const catListQuery = useQuery(categoriesQuery())
  const tagListQuery = useQuery(tagsQuery())
  const accountId = resolveDraftAccountId(draft)
  const isBusy = isEnriching || isPending
  const tags = tagListQuery.data ?? []

  return (
    <div className="space-y-5">
      <CombineAccountMismatch accountsDiffer={accountsDiffer} />
      <CombineTotalBanner
        transactionCount={transactions.length}
        summedAmount={summedAmount}
        sharedCurrency={sharedCurrency}
        hasSourceEmails={hasSourceEmails}
        isEnriching={isEnriching}
        disabled={isPending || draft.tagCreatePending}
        magicStatus={draft.magicStatus}
        onMagicEnrich={onMagicEnrich}
      />

      <TransactionForm
        note={{
          disabled: isBusy,
          value: draft.note,
          onChange: (value) => editDraft("note", { note: value }),
          valid: draft.magicChangedFields.has("Note"),
        }}
        details={
          <TransactionFormFields
            values={{
              remark: draft.remark,
              category: draft.category,
              accountId,
              date: draft.date,
              time: draft.time,
            }}
            options={{
              categories: catListQuery.data,
              accounts,
              tagPicker: {
                tags,
                selectedTagIds: draft.selectedTagIds,
                onChange: onSelectedTagIdsChange,
                draftTagNames: draft.draftTagNames,
                onDraftTagNamesChange,
                onCreatePendingChange: setTagCreatePending,
                disabled: isBusy,
              },
              tagPickerKey: resolveTagPickerKey(selectionKey),
            }}
            handlers={buildCombineFieldHandlers(primaryTransaction, editDraft)}
            meta={{
              remarkRequired: true,
              remarkError: getRemarkError(draft.remark),
              missingAccountLabel: getMissingAccountLabel(
                transactions,
                accountId
              ),
              dateLabel: "Occurred date and time",
              dateAriaLabel: "Combined transaction date and time",
              inert: isEnriching,
              validFields: draft.magicChangedFields,
            }}
          />
        }
      />
    </div>
  )
}
