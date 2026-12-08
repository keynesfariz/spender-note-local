"use client"

import { useQuery } from "@tanstack/react-query"
import { useMemo, useState, type SubmitEvent } from "react"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { accountsQuery } from "@/lib/api/accounts"
import { gmailStatusQuery, sendersQuery } from "@/lib/api/settings"
import { type SavedSettingsView } from "@/lib/api/types.generated"
import { dateInputToUtcIso } from "@/lib/format"
import {
  AddSenderForm,
  INITIAL_NEW_SENDER,
  NO_DEFAULT_ACCOUNT,
  type NewSenderDraft,
} from "./add-sender-form"
import { GmailConnectionCard } from "./gmail-connection-card"
import { SenderListRow } from "./sender-list-row"
import {
  useGmailSendersMutations,
  type GmailSendersFeedback,
} from "./use-gmail-senders-mutations"

function parseBackfillDate(
  backfill: string,
  timezone: string | null | undefined
): { value: string | undefined; error: string | null } {
  if (!backfill.trim()) return { value: undefined, error: null }
  try {
    return { value: dateInputToUtcIso(backfill, timezone), error: null }
  } catch (err) {
    return {
      value: undefined,
      error: err instanceof Error ? err.message : "Invalid backfill date.",
    }
  }
}

function SenderListSection({
  senders,
  timezone,
  onUpdateBackfill,
  onToggleEnabled,
  onDelete,
}: {
  senders: readonly Parameters<typeof SenderListRow>[0]["sender"][]
  timezone: string | null | undefined
  onUpdateBackfill: (id: string, backfillFromUtc: string) => void
  onToggleEnabled: (id: string, enabled: boolean) => void
  onDelete: (id: string) => void
}) {
  if (senders.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No senders configured yet.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      {senders.map((sender, idx) => (
        <SenderListRow
          key={sender.id}
          sender={sender}
          timezone={timezone}
          showSeparator={idx > 0}
          onUpdateBackfill={(backfill) => onUpdateBackfill(sender.id, backfill)}
          onToggleEnabled={(enabled) => onToggleEnabled(sender.id, enabled)}
          onDelete={() => onDelete(sender.id)}
        />
      ))}
    </div>
  )
}

function buildDefaultAccountItems(
  accounts: readonly { id: string; name: string }[] | undefined
) {
  return [
    { value: NO_DEFAULT_ACCOUNT, label: "Default account (optional)" },
    ...(accounts ?? []).map((acct) => ({
      value: acct.id,
      label: acct.name,
    })),
  ]
}

function resolveBatchLimit(
  draft: number | null,
  settings: SavedSettingsView | undefined
) {
  return draft ?? settings?.sync_batch_limit ?? 50
}

export function GmailSendersTab({
  settings,
}: {
  settings: SavedSettingsView | undefined
}) {
  const senders = useQuery(sendersQuery())
  const gmail = useQuery(gmailStatusQuery())
  const accounts = useQuery(accountsQuery())

  const [batchLimitDraft, setBatchLimitDraft] = useState<number | null>(null)
  const [newSender, setNewSender] = useState<NewSenderDraft>(INITIAL_NEW_SENDER)
  const [feedback, setFeedback] = useState<GmailSendersFeedback>({
    syncSettingsMessage: null,
    senderMessage: null,
    gmailError: null,
  })

  const batchLimit = resolveBatchLimit(batchLimitDraft, settings)
  const senderList = senders.data ?? []

  const defaultAccountItems = useMemo(
    () => buildDefaultAccountItems(accounts.data),
    [accounts.data]
  )

  const {
    syncSettingsMutation,
    createSenderMutation,
    updateSenderMutation,
    deleteSenderMutation,
    disconnectGmailMutation,
  } = useGmailSendersMutations({ setNewSender, setFeedback })

  function handleAddSender(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    setFeedback((prev) => ({ ...prev, senderMessage: null }))
    const parsedBackfill = parseBackfillDate(
      newSender.backfill,
      settings?.timezone
    )
    if (parsedBackfill.error) {
      setFeedback((prev) => ({ ...prev, senderMessage: parsedBackfill.error }))
      return
    }
    createSenderMutation.mutate({
      email: newSender.email,
      role_hint: newSender.role,
      default_account_id:
        newSender.accountId !== NO_DEFAULT_ACCOUNT ? newSender.accountId : null,
      backfill_from_utc: parsedBackfill.value,
    })
  }

  return (
    <div className="space-y-6">
      <GmailConnectionCard
        gmail={gmail.data}
        gmailError={feedback.gmailError}
        disconnectPending={disconnectGmailMutation.isPending}
        onDisconnect={() => disconnectGmailMutation.mutate()}
        batchLimit={batchLimit}
        setBatchLimitDraft={setBatchLimitDraft}
        onSaveBatchLimit={(event) => {
          event.preventDefault()
          setFeedback((prev) => ({ ...prev, syncSettingsMessage: null }))
          syncSettingsMutation.mutate({ sync_batch_limit: batchLimit })
        }}
        batchLimitPending={syncSettingsMutation.isPending}
        syncSettingsMessage={feedback.syncSettingsMessage}
      />

      <Card>
        <CardHeader>
          <CardTitle>Email Senders</CardTitle>
          <CardDescription>
            Each sender maintains an independent sync cursor. Moving a backfill
            date earlier rewinds that sender&apos;s cursor to fetch older
            emails.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <AddSenderForm
            newSender={newSender}
            setNewSender={setNewSender}
            defaultAccountItems={defaultAccountItems}
            isPending={createSenderMutation.isPending}
            onSubmit={handleAddSender}
          />

          {feedback.senderMessage && (
            <p className="text-sm">{feedback.senderMessage}</p>
          )}

          <SenderListSection
            senders={senderList}
            timezone={settings?.timezone}
            onUpdateBackfill={(id, backfill_from_utc) =>
              updateSenderMutation.mutate({ id, backfill_from_utc })
            }
            onToggleEnabled={(id, enabled) =>
              updateSenderMutation.mutate({ id, enabled })
            }
            onDelete={(id) => deleteSenderMutation.mutate(id)}
          />
        </CardContent>
      </Card>
    </div>
  )
}
