"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  useCallback,
  useId,
  useRef,
  useState,
  type ReactNode,
  type SubmitEvent,
} from "react"

import { CreateFormDrawer } from "@/components/detail-drawer-content"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { accountsQuery } from "@/lib/api/accounts"
import { transactionInspectorQuery } from "@/lib/api/transaction-inspector"
import {
  saveTransfersApi,
  type TransferMutationItem,
} from "@/lib/api/transactions"
import { invalidateTriageRelatedQueries } from "@/lib/api/triage"
import {
  type Draft,
  type TransferTarget,
  initialDraft,
  buildTransferItem,
} from "./transfer-draft"
import { TransferFields } from "./transfer-fields"

function getSingleTransferTitle(target: TransferTarget): string {
  if (target.cardPayment) return "Mark as card payment"
  if (target.transaction?.kind === "transfer") return "Edit transfer"
  return target.transaction ? "Mark as transfer" : "Transfer"
}

function getTransferDialogTitle(targets: TransferTarget[]): string {
  if (targets.length !== 1) return "Mark as transfer"
  return getSingleTransferTitle(targets[0])
}

function getTransferErrorMessage(
  mutationError: Error | null,
  accountsError: Error | null
): string | undefined {
  return mutationError?.message ?? accountsError?.message
}

function createInitialDrafts(
  targets: TransferTarget[],
  timezone?: string | null,
  defer?: boolean
): Draft[] {
  return defer ? [] : targets.map((target) => initialDraft(target, timezone))
}

async function resolveTransferEmailIds(
  target: TransferTarget,
  queryClient: ReturnType<typeof useQueryClient>,
  cache: Map<string, string[]>
): Promise<string[] | undefined> {
  if (target.skippedEmailId) return [target.skippedEmailId]
  if (target.emailIds) return target.emailIds

  const tx = target.transaction
  if (!tx || tx.kind === "transfer") return undefined

  const cached = cache.get(tx.id)
  if (cached) return cached

  const detail = await queryClient.fetchQuery(transactionInspectorQuery(tx.id))
  const emailIds = detail.sources.map((source) => source.email_id)
  cache.set(tx.id, emailIds)
  return emailIds
}

function TransferFormBody({
  accountsPending,
  accountsData,
  errorMessage,
  drafts,
  targets,
  timezone,
  isPending,
  updateDraft,
}: {
  accountsPending: boolean
  accountsData: ReturnType<typeof useQuery<Awaited<ReturnType<NonNullable<ReturnType<typeof accountsQuery>["queryFn"]>>>>>["data"]
  errorMessage: string | undefined
  drafts: Draft[]
  targets: TransferTarget[]
  timezone?: string | null
  isPending: boolean
  updateDraft: (index: number, patch: Partial<Draft>) => void
}) {
  return (
    <>
      {accountsPending && (
        <p role="status" className="text-sm">
          Loading accounts…
        </p>
      )}
      {errorMessage && (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}
      {accountsData &&
        drafts.map((draft, index) => (
          <TransferFields
            key={draft.requestId}
            draft={draft}
            target={targets[index]}
            accounts={accountsData}
            timezone={timezone}
            disabled={isPending}
            index={index}
            updateDraft={updateDraft}
          />
        ))}
    </>
  )
}

export function TransferFormDialog({
  targets,
  timezone,
  onClose,
  onSuccess,
  trigger,
}: {
  targets: TransferTarget[]
  timezone?: string | null
  onClose?: () => void
  onSuccess?: () => void
  trigger?: ReactNode
}) {
  const formId = useId()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(!trigger)
  const accounts = useQuery({ ...accountsQuery(), enabled: open })
  const [drafts, setDrafts] = useState(() =>
    createInitialDrafts(targets, timezone, Boolean(trigger))
  )
  const updateDraft = useCallback((index: number, patch: Partial<Draft>) => {
    setDrafts((current) =>
      current.map((item, position) =>
        position === index ? { ...item, ...patch } : item
      )
    )
  }, [])
  const saved = useRef(false)
  const evidenceIds = useRef(new Map<string, string[]>())
  const mutation = useMutation({
    mutationFn: async () => {
      const items = await Promise.all(
        targets.map(async (target, index): Promise<TransferMutationItem> => {
          const emailIds = await resolveTransferEmailIds(
            target,
            queryClient,
            evidenceIds.current
          )
          return buildTransferItem(
            target,
            drafts[index],
            accounts.data,
            emailIds,
            timezone
          )
        })
      )
      return saveTransfersApi(items)
    },
    onSuccess: () => {
      invalidateTriageRelatedQueries(queryClient)
      saved.current = true
      setOpen(false)
    },
  })

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!mutation.isPending) mutation.mutate()
  }

  function handleOpenChange(nextOpen: boolean) {
    if (mutation.isPending) return
    if (nextOpen && trigger) {
      saved.current = false
      evidenceIds.current.clear()
      setDrafts(targets.map((target) => initialDraft(target, timezone)))
      mutation.reset()
    }
    setOpen(nextOpen)
  }

  const submitDisabled = mutation.isPending || !accounts.data
  const submitLabel = mutation.isPending ? "Saving…" : "Confirm"
  const errorMessage = getTransferErrorMessage(mutation.error, accounts.error)

  return (
    <CreateFormDrawer
      open={open}
      trigger={trigger}
      onOpenChange={handleOpenChange}
      onOpenChangeComplete={(nextOpen) => {
        if (nextOpen) return
        if (saved.current) onSuccess?.()
        onClose?.()
      }}
      formId={formId}
      title={getTransferDialogTitle(targets)}
      description={`Account balances reflect each transfer. Transfers stay out of net spending. Times use ${timezone || "UTC"}.`}
      onSubmit={submit}
      submitLabel={submitLabel}
      submitDisabled={submitDisabled}
    >
      <TransferFormBody
        accountsPending={accounts.isPending}
        accountsData={accounts.data}
        errorMessage={errorMessage}
        drafts={drafts}
        targets={targets}
        timezone={timezone}
        isPending={mutation.isPending}
        updateDraft={updateDraft}
      />
    </CreateFormDrawer>
  )
}
