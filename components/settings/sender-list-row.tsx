"use client"

import { DatePicker } from "@/components/date-picker"
import { DestructiveConfirmationContent } from "@/components/destructive-confirmation-content"
import { IconTooltip } from "@/components/icon-tooltip"
import { AlertDialog, AlertDialogTrigger } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import type { SenderRecord } from "@/lib/api/types.generated"
import {
  dateInputToUtcIso,
  formatRelativeUtc,
  formatUtcInTimezone,
  utcToDateInputValue,
} from "@/lib/format"

function SenderSyncStatus({
  lastSyncAtUtc,
  timezone,
}: {
  lastSyncAtUtc: string | null
  timezone: string | null | undefined
}) {
  if (!lastSyncAtUtc) return " · Never synced"
  return (
    <IconTooltip label={formatUtcInTimezone(lastSyncAtUtc, timezone)}>
      <span> · Last synced {formatRelativeUtc(lastSyncAtUtc)}</span>
    </IconTooltip>
  )
}

export function SenderListRow({
  sender,
  timezone,
  showSeparator,
  onUpdateBackfill,
  onToggleEnabled,
  onDelete,
}: {
  sender: SenderRecord
  timezone: string | null | undefined
  showSeparator: boolean
  onUpdateBackfill: (backfillFromUtc: string) => void
  onToggleEnabled: (enabled: boolean) => void
  onDelete: () => void
}) {
  const backfillDateValue = utcToDateInputValue(
    sender.backfill_from_utc,
    timezone
  )
  const isEnabled = sender.enabled === 1

  return (
    <div>
      {showSeparator && <Separator className="mb-3" />}
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <div>
          <p className="font-medium">{sender.email}</p>
          <p className="text-xs text-muted-foreground">
            Role: {sender.role_hint} · Backfill from {backfillDateValue}
            <SenderSyncStatus
              lastSyncAtUtc={sender.last_sync_at_utc}
              timezone={timezone}
            />
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <DatePicker
            ariaLabel={`Backfill date for ${sender.email}`}
            className="w-44"
            value={backfillDateValue}
            onChange={(nextDate) => {
              if (!nextDate) return
              onUpdateBackfill(dateInputToUtcIso(nextDate, timezone))
            }}
          />

          <div className="flex items-center gap-2">
            <Checkbox
              id={`sender-enabled-${sender.id}`}
              checked={isEnabled}
              onCheckedChange={(checked) => onToggleEnabled(Boolean(checked))}
            />
            <Label htmlFor={`sender-enabled-${sender.id}`}>
              {isEnabled ? "Enabled" : "Disabled"}
            </Label>
          </div>

          <AlertDialog>
            <AlertDialogTrigger
              render={<Button type="button" variant="destructive" size="sm" />}
            >
              Remove
            </AlertDialogTrigger>
            <DestructiveConfirmationContent
              title={`Remove ${sender.email}?`}
              description={`This permanently removes ${sender.email} and its sync cursor from your trusted senders list.`}
              confirmLabel="Remove sender permanently"
              onConfirm={onDelete}
            />
          </AlertDialog>
        </div>
      </div>
    </div>
  )
}
