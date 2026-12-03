"use client"

import { GmailConnectionCard } from "./gmail-connection-card"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState, type SubmitEvent } from "react"

import { DatePicker } from "@/components/date-picker"
import { DestructiveConfirmationContent } from "@/components/destructive-confirmation-content"
import { IconTooltip } from "@/components/icon-tooltip"
import { AlertDialog, AlertDialogTrigger } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { accountsQuery } from "@/lib/api/accounts"
import {
  createSenderApi,
  deleteSenderApi,
  disconnectGmailApi,
  gmailStatusQuery,
  sendersQuery,
  updateSenderApi,
  updateSyncSettingsApi,
} from "@/lib/api/settings"
import { type SavedSettingsView } from "@/lib/api/types.generated"
import {
  dateInputToUtcIso,
  formatRelativeUtc,
  formatUtcInTimezone,
  utcToDateInputValue,
} from "@/lib/format"

const NO_DEFAULT_ACCOUNT = "__none__"

const SENDER_ROLE_OPTIONS = [
  { value: "auto", label: "Auto-detect role" },
  { value: "card_charge", label: "Card charge alert" },
  { value: "receipt", label: "Merchant receipt" },
] as const

type NewSenderDraft = {
  email: string
  role: "auto" | "card_charge" | "receipt"
  accountId: string
  backfill: string
}

const INITIAL_NEW_SENDER: NewSenderDraft = {
  email: "",
  role: "auto",
  accountId: NO_DEFAULT_ACCOUNT,
  backfill: "",
}

export function GmailSendersTab({
  settings,
}: {
  settings: SavedSettingsView | undefined
}) {
  const queryClient = useQueryClient()
  const senders = useQuery(sendersQuery())
  const gmail = useQuery(gmailStatusQuery())
  const accounts = useQuery(accountsQuery())

  const [batchLimitDraft, setBatchLimitDraft] = useState<number | null>(null)
  const [newSender, setNewSender] = useState<NewSenderDraft>(INITIAL_NEW_SENDER)
  const [feedback, setFeedback] = useState<{
    syncSettingsMessage: string | null
    senderMessage: string | null
    gmailError: string | null
  }>({
    syncSettingsMessage: null,
    senderMessage: null,
    gmailError: null,
  })

  const batchLimit = batchLimitDraft ?? settings?.sync_batch_limit ?? 50

  const defaultAccountItems = useMemo(
    () => [
      { value: NO_DEFAULT_ACCOUNT, label: "Default account (optional)" },
      ...(accounts.data ?? []).map((acct) => ({
        value: acct.id,
        label: acct.name,
      })),
    ],
    [accounts.data]
  )

  const syncSettingsMutation = useMutation({
    mutationFn: updateSyncSettingsApi,
    onSuccess: () => {
      setFeedback((prev) => ({
        ...prev,
        syncSettingsMessage: "Sync settings saved.",
      }))
      void queryClient.invalidateQueries({ queryKey: ["settings"] })
    },
    onError: (err) => {
      setFeedback((prev) => ({
        ...prev,
        syncSettingsMessage:
          err instanceof Error ? err.message : "Failed to save sync settings.",
      }))
    },
  })

  const createSenderMutation = useMutation({
    mutationFn: createSenderApi,
    onSuccess: () => {
      setNewSender(INITIAL_NEW_SENDER)
      setFeedback((prev) => ({ ...prev, senderMessage: "Sender added." }))
      void queryClient.invalidateQueries({ queryKey: ["senders"] })
    },
    onError: (err) => {
      setFeedback((prev) => ({
        ...prev,
        senderMessage:
          err instanceof Error ? err.message : "Could not add sender.",
      }))
    },
  })

  const updateSenderMutation = useMutation({
    mutationFn: updateSenderApi,
    onSuccess: () => {
      setFeedback((prev) => ({ ...prev, senderMessage: "Sender updated." }))
      void queryClient.invalidateQueries({ queryKey: ["senders"] })
    },
    onError: (err) => {
      setFeedback((prev) => ({
        ...prev,
        senderMessage:
          err instanceof Error ? err.message : "Could not update sender.",
      }))
    },
  })

  const deleteSenderMutation = useMutation({
    mutationFn: deleteSenderApi,
    onSuccess: () => {
      setFeedback((prev) => ({ ...prev, senderMessage: "Sender removed." }))
      void queryClient.invalidateQueries({ queryKey: ["senders"] })
    },
    onError: (err) => {
      setFeedback((prev) => ({
        ...prev,
        senderMessage:
          err instanceof Error ? err.message : "Could not remove sender.",
      }))
    },
  })

  const disconnectGmailMutation = useMutation({
    mutationFn: disconnectGmailApi,
    onSuccess: () => {
      setFeedback((prev) => ({ ...prev, gmailError: null }))
      void queryClient.invalidateQueries({ queryKey: ["gmail-status"] })
    },
    onError: (err) => {
      setFeedback((prev) => ({
        ...prev,
        gmailError:
          err instanceof Error ? err.message : "Could not disconnect Gmail.",
      }))
    },
  })

  function handleAddSender(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    setFeedback((prev) => ({ ...prev, senderMessage: null }))
    let backfillUtc: string | undefined
    if (newSender.backfill.trim()) {
      try {
        backfillUtc = dateInputToUtcIso(newSender.backfill, settings?.timezone)
      } catch (err) {
        setFeedback((prev) => ({
          ...prev,
          senderMessage:
            err instanceof Error ? err.message : "Invalid backfill date.",
        }))
        return
      }
    }
    createSenderMutation.mutate({
      email: newSender.email,
      role_hint: newSender.role,
      default_account_id:
        newSender.accountId !== NO_DEFAULT_ACCOUNT ? newSender.accountId : null,
      backfill_from_utc: backfillUtc,
    })
  }

  return (
    <>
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
          <form
            onSubmit={handleAddSender}
            className="grid gap-3 rounded-lg border p-4 sm:grid-cols-5"
          >
            <Field className="sm:col-span-2">
              <FieldLabel>Sender email</FieldLabel>
              <Input
                type="email"
                required
                placeholder="alerts@bank.com"
                value={newSender.email}
                onChange={(e) =>
                  setNewSender((prev) => ({ ...prev, email: e.target.value }))
                }
              />
            </Field>

            <Field>
              <FieldLabel>Sender role</FieldLabel>
              <Select
                items={SENDER_ROLE_OPTIONS}
                value={newSender.role}
                onValueChange={(v) => {
                  if (v === "auto" || v === "card_charge" || v === "receipt") {
                    setNewSender((prev) => ({ ...prev, role: v }))
                  }
                }}
              >
                <SelectTrigger className="w-full" aria-label="Sender role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SENDER_ROLE_OPTIONS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field>
              <FieldLabel>Default account</FieldLabel>
              <Select
                items={defaultAccountItems}
                value={newSender.accountId}
                onValueChange={(v) =>
                  setNewSender((prev) => ({
                    ...prev,
                    accountId: v ?? NO_DEFAULT_ACCOUNT,
                  }))
                }
              >
                <SelectTrigger className="w-full" aria-label="Default account">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {defaultAccountItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <div className="flex items-end gap-2">
              <Field className="min-w-0 flex-1">
                <FieldLabel>Backfill start date</FieldLabel>
                <DatePicker
                  value={newSender.backfill}
                  onChange={(backfill) =>
                    setNewSender((prev) => ({ ...prev, backfill }))
                  }
                  placeholder="Optional"
                  clearable
                  ariaLabel="Backfill start date"
                />
              </Field>
              <Button
                type="submit"
                size="sm"
                disabled={createSenderMutation.isPending}
              >
                Add
              </Button>
            </div>
          </form>

          {feedback.senderMessage && (
            <p className="text-sm">{feedback.senderMessage}</p>
          )}

          {(senders.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No senders configured yet.
            </p>
          ) : (
            <div className="space-y-3">
              {(senders.data ?? []).map((sender, idx) => (
                <div key={sender.id}>
                  {idx > 0 && <Separator className="mb-3" />}
                  <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div>
                      <p className="font-medium">{sender.email}</p>
                      <p className="text-xs text-muted-foreground">
                        Role: {sender.role_hint} · Backfill from{" "}
                        {utcToDateInputValue(
                          sender.backfill_from_utc,
                          settings?.timezone
                        )}
                        {sender.last_sync_at_utc ? (
                          <IconTooltip
                            label={formatUtcInTimezone(
                              sender.last_sync_at_utc,
                              settings?.timezone
                            )}
                          >
                            <span>
                              {" "}
                              · Last synced{" "}
                              {formatRelativeUtc(sender.last_sync_at_utc)}
                            </span>
                          </IconTooltip>
                        ) : (
                          " · Never synced"
                        )}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <DatePicker
                        ariaLabel={`Backfill date for ${sender.email}`}
                        className="w-44"
                        value={utcToDateInputValue(
                          sender.backfill_from_utc,
                          settings?.timezone
                        )}
                        onChange={(nextDate) => {
                          if (!nextDate) return
                          updateSenderMutation.mutate({
                            id: sender.id,
                            backfill_from_utc: dateInputToUtcIso(
                              nextDate,
                              settings?.timezone
                            ),
                          })
                        }}
                      />

                      <div className="flex items-center gap-2">
                        <Checkbox
                          id={`sender-enabled-${sender.id}`}
                          checked={sender.enabled === 1}
                          onCheckedChange={(checked) =>
                            updateSenderMutation.mutate({
                              id: sender.id,
                              enabled: Boolean(checked),
                            })
                          }
                        />
                        <Label htmlFor={`sender-enabled-${sender.id}`}>
                          {sender.enabled === 1 ? "Enabled" : "Disabled"}
                        </Label>
                      </div>

                      <AlertDialog>
                        <AlertDialogTrigger
                          render={
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                            />
                          }
                        >
                          Remove
                        </AlertDialogTrigger>
                        <DestructiveConfirmationContent
                          title={`Remove ${sender.email}?`}
                          description={`This permanently removes ${sender.email} and its sync cursor from your trusted senders list.`}
                          confirmLabel="Remove sender permanently"
                          onConfirm={() =>
                            deleteSenderMutation.mutate(sender.id)
                          }
                        />
                      </AlertDialog>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </>
  )
}
