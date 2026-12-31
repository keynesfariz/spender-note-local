import { useQuery } from "@tanstack/react-query"
import { useId, useState, type Ref } from "react"
import { InspectorReviewActions } from "./inspector-review-actions"
import {
  InspectorDetailsForm,
  type InspectorDetailsFormProps,
} from "./transaction-inspector-details-form"
import {
  InspectorAlerts,
  InspectorSourceTabContent,
  InspectorSummaryHeader,
  InspectorTransferDetails,
  InspectorTransferDialog,
} from "./transaction-inspector-sections"
import { TransactionForm } from "@/components/transactions/transaction-form"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import { getErrorMessage } from "@/lib/errors"
import {
  useTransactionInspector,
  type NavigationGuard,
  type Review,
} from "@/hooks/use-transaction-inspector"
import { categoriesQuery } from "@/lib/api/categories"
import { tagsQuery } from "@/lib/api/tags"
import { transactionInspectorQuery } from "@/lib/api/transaction-inspector"
import {
  type AccountOption,
  type CategorySummary,
  type TagSummary,
  type TransactionInspectorView,
} from "@/lib/api/types.generated"

export type { NavigationGuard, Review }

type InspectorProps = {
  transactionId: string
  accounts: AccountOption[]
  localCurrency: string
  timezone: string | null | undefined
  onTransactionMutated?: () => void
  review: Review
  navigationGuard: Ref<NavigationGuard>
}

export function InspectorBody(props: InspectorProps) {
  const detailQuery = useQuery(
    transactionInspectorQuery(props.transactionId, props.review.neighborScope)
  )
  const { data: categories } = useQuery(categoriesQuery())
  const { data: tags } = useQuery(tagsQuery())
  if (detailQuery.isPending) {
    return (
      <div className="space-y-3 py-4">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    )
  }

  const detail = detailQuery.data
  if (!detail) {
    return (
      <Alert variant="destructive">
        <AlertDescription>
          {getErrorMessage(detailQuery.error, "Transaction not found.")}
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <InspectorForm
      key={detail.transaction.id}
      {...props}
      detail={detail}
      categories={categories}
      tags={tags}
    />
  )
}

function InspectorDetailsSlot(props: InspectorDetailsFormProps) {
  const { inspector, onOpenTransferEditor } = props
  if (inspector.isTransfer) {
    return (
      <InspectorTransferDetails
        saveDisabled={inspector.saveDisabled}
        isDeleting={inspector.isDeleting}
        onEditTransfer={onOpenTransferEditor}
        onDelete={inspector.deleteTransaction}
      />
    )
  }

  return <InspectorDetailsForm {...props} />
}

function InspectorFormBody({
  detail,
  detailFormId,
  inspector,
  accounts,
  categories,
  tags,
  localCurrency,
  timezone,
  review,
  nonTransactionDialogOpen,
  onOpenTransferEditor,
  onNonTransactionDialogOpenChange,
}: {
  detail: TransactionInspectorView
  detailFormId: string
  inspector: ReturnType<typeof useTransactionInspector>
  accounts: AccountOption[]
  categories?: CategorySummary[]
  tags?: TagSummary[]
  localCurrency: string
  timezone: string | null | undefined
  review: Review
  nonTransactionDialogOpen: boolean
  onOpenTransferEditor: () => void
  onNonTransactionDialogOpenChange: (open: boolean) => void
}) {
  const {
    isTransfer,
    isIncome,
    reviewed,
    draft,
    isEnriching,
    saveDisabled,
    editDraft,
    handleMarkReviewed,
    splitSource,
    isUpdating,
  } = inspector

  const canReclassify = !isIncome && detail.sources.length > 0
  const isFormInert = isEnriching || review.pending
  const sourceTabContent =
    detail.sources.length > 0 ? (
      <InspectorSourceTabContent
        detail={detail}
        isTransfer={isTransfer}
        isIncome={isIncome}
        timezone={timezone}
        saveDisabled={saveDisabled}
        onSplitSource={splitSource}
      />
    ) : undefined

  return (
    <TransactionForm
      initialTab={review.initialTab}
      note={{
        disabled: isTransfer || isFormInert,
        value: draft.note,
        onChange: (value) => editDraft("note", { note: value }),
        valid: draft.magicChangedFields.has("Note"),
      }}
      noteActions={
        isTransfer ? undefined : (
          <InspectorReviewActions
            form={detailFormId}
            canAdvance={review.next}
            reviewed={reviewed}
            saveDisabled={saveDisabled}
            onMarkReviewed={handleMarkReviewed}
            saving={isUpdating}
          />
        )
      }
      details={
        <InspectorDetailsSlot
          detailFormId={detailFormId}
          inspector={inspector}
          accounts={accounts}
          categories={categories}
          tags={tags}
          localCurrency={localCurrency}
          review={review}
          canReclassify={canReclassify}
          isFormInert={isFormInert}
          nonTransactionDialogOpen={nonTransactionDialogOpen}
          onOpenTransferEditor={onOpenTransferEditor}
          onNonTransactionDialogOpenChange={onNonTransactionDialogOpenChange}
        />
      }
      sourceTab={{
        count: detail.sources.length,
        content: sourceTabContent,
      }}
    />
  )
}

function InspectorForm({
  accounts,
  localCurrency,
  timezone,
  onTransactionMutated,
  review,
  navigationGuard,
  detail,
  categories,
  tags,
}: InspectorProps & {
  detail: TransactionInspectorView
  categories?: CategorySummary[]
  tags?: TagSummary[]
}) {
  const [transferEditorOpen, setTransferEditorOpen] = useState(false)
  const [nonTransactionDialogOpen, setNonTransactionDialogOpen] =
    useState(false)
  const detailFormId = useId()
  const inspector = useTransactionInspector({
    detail,
    accounts,
    localCurrency,
    timezone,
    onTransactionMutated,
    review,
    navigationGuard,
    transferEditorOpen,
  })
  const {
    tx,
    isTransfer,
    draft,
    isEnriching,
    formError,
    statusMessage,
    saveDisabled,
    handleMagicEnrich,
  } = inspector

  const accountOption = accounts.find((a) => a.id === tx.account_id)

  return (
    <div className="space-y-5">
      <InspectorSummaryHeader
        tx={tx}
        isTransfer={isTransfer}
        accountType={accountOption?.type}
        timezone={timezone}
        sourceCount={detail.sources.length}
        isEnriching={isEnriching}
        saveDisabled={saveDisabled}
        magicStatus={draft.magicStatus}
        onMagicEnrich={handleMagicEnrich}
      />
      <InspectorAlerts formError={formError} statusMessage={statusMessage} />

      <InspectorTransferDialog
        open={transferEditorOpen}
        tx={tx}
        isTransfer={isTransfer}
        sources={detail.sources}
        timezone={timezone}
        onClose={() => setTransferEditorOpen(false)}
        onSuccess={() => {
          onTransactionMutated?.()
          review.close()
        }}
      />

      <InspectorFormBody
        detail={detail}
        detailFormId={detailFormId}
        inspector={inspector}
        accounts={accounts}
        categories={categories}
        tags={tags}
        localCurrency={localCurrency}
        timezone={timezone}
        review={review}
        nonTransactionDialogOpen={nonTransactionDialogOpen}
        onOpenTransferEditor={() => setTransferEditorOpen(true)}
        onNonTransactionDialogOpenChange={setNonTransactionDialogOpen}
      />
    </div>
  )
}
