"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import {
  deleteTriagePolicyApi,
  invalidateTriageRelatedQueries,
  triagePoliciesQuery,
  updateTriagePolicyApi,
} from "@/lib/api/triage"
import { type SenderTriagePolicyView } from "@/lib/api/types.generated"

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

function getPolicyMetadata(policy: SenderTriagePolicyView) {
  const isIgnore = policy.action === "ignore"
  return {
    badgeLabel: isIgnore ? "Always ignore" : "Always import",
    badgeVariant: isIgnore ? ("outline" as const) : ("secondary" as const),
    nextAction: isIgnore ? ("admit" as const) : ("ignore" as const),
    switchLabel: isIgnore
      ? "Switch to Always import"
      : "Switch to Always ignore",
    showIgnoredCount: isIgnore || policy.ignored_count > 0,
    patternLine: [
      `Subject pattern: ${policy.subject_pattern || "(any)"}`,
      policy.body_cue ? `Body cue: ${policy.body_cue}` : null,
    ]
      .filter(Boolean)
      .join(" · "),
  }
}

function DeletePolicyDialog({
  senderEmail,
  isBusy,
  isDeleting,
  onDelete,
}: {
  senderEmail: string
  isBusy: boolean
  isDeleting: boolean
  onDelete: () => void
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger
        render={
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={isBusy}
          />
        }
      >
        Delete
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Delete learned rule for {senderEmail}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Future matching emails will be evaluated without this rule. Existing
            imported transactions are never deleted.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isBusy}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={isBusy}
            onClick={onDelete}
          >
            {isDeleting ? "Deleting..." : "Delete rule"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function SenderPolicyRow({
  policy,
  showSeparator,
  isBusy,
  isUpdating,
  isDeleting,
  onToggleAction,
  onDelete,
}: {
  policy: SenderTriagePolicyView
  showSeparator: boolean
  isBusy: boolean
  isUpdating: boolean
  isDeleting: boolean
  onToggleAction: (action: "admit" | "ignore") => void
  onDelete: () => void
}) {
  const meta = getPolicyMetadata(policy)

  return (
    <div>
      {showSeparator && <Separator className="mb-3" />}
      <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-foreground">
              {policy.sender_email}
            </span>
            <Badge variant={meta.badgeVariant}>{meta.badgeLabel}</Badge>
            {meta.showIgnoredCount && (
              <Badge variant="outline">{policy.ignored_count} ignored</Badge>
            )}
            {policy.ghost_count > 0 && (
              <Badge variant="outline">{policy.ghost_count} skipped</Badge>
            )}
          </div>
          <p className="font-mono text-xs wrap-break-word text-muted-foreground">
            {meta.patternLine}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isBusy}
            onClick={() => onToggleAction(meta.nextAction)}
          >
            {isUpdating ? "Updating..." : meta.switchLabel}
          </Button>

          <DeletePolicyDialog
            senderEmail={policy.sender_email}
            isBusy={isBusy}
            isDeleting={isDeleting}
            onDelete={onDelete}
          />
        </div>
      </div>
    </div>
  )
}

export function LearnedSenderPoliciesSection({
  onRecoveryMessage,
}: {
  onRecoveryMessage: (message: string | null) => void
}) {
  const queryClient = useQueryClient()
  const policiesQuery = useQuery(triagePoliciesQuery())

  const updatePolicyMutation = useMutation({
    mutationFn: (vars: { id: string; action: "admit" | "ignore" }) =>
      updateTriagePolicyApi(vars.id, { action: vars.action }),
    onMutate: () => {
      deletePolicyMutation.reset()
      onRecoveryMessage(null)
    },
    onSuccess: (updated) => {
      invalidateTriageRelatedQueries(queryClient)
      const restoredCount = updated.restoredGhostCount ?? 0
      if (restoredCount > 0) {
        onRecoveryMessage(
          `Updated rule for ${updated.sender_email}. ${restoredCount} previously ignored ${restoredCount === 1 ? "email is" : "emails are"} now visible in Skipped.`
        )
      }
    },
  })

  const deletePolicyMutation = useMutation({
    mutationFn: deleteTriagePolicyApi,
    onMutate: () => {
      updatePolicyMutation.reset()
      onRecoveryMessage(null)
    },
    onSuccess: (res) => {
      invalidateTriageRelatedQueries(queryClient)
      if (res.restoredGhostCount > 0) {
        onRecoveryMessage(
          `Rule deleted. ${res.restoredGhostCount} previously ignored ${res.restoredGhostCount === 1 ? "email" : "emails"} returned to Skipped for review.`
        )
      }
    },
  })

  const policies = policiesQuery.data ?? []
  const isPolicyBusy =
    updatePolicyMutation.isPending || deletePolicyMutation.isPending
  const policyError = updatePolicyMutation.isError
    ? getErrorMessage(
        updatePolicyMutation.error,
        "Failed to update triage rule."
      )
    : deletePolicyMutation.isError
      ? getErrorMessage(
          deletePolicyMutation.error,
          "Failed to delete triage rule."
        )
      : null

  return (
    <Card>
      <CardHeader>
        <CardTitle>Learned Sender Policies</CardTitle>
        <CardDescription>
          Per-sender rules learned when you promote or always ignore skipped
          emails on Transactions. Deleting a rule stops automatic triage on
          future emails without removing imported transactions.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {policyError && (
          <Alert variant="destructive">
            <AlertDescription>{policyError}</AlertDescription>
          </Alert>
        )}

        {policiesQuery.isPending ? (
          <div className="space-y-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : policiesQuery.isError ? (
          <Alert variant="destructive">
            <AlertDescription>
              {getErrorMessage(
                policiesQuery.error,
                "Failed to load learned triage policies."
              )}
            </AlertDescription>
          </Alert>
        ) : policies.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No learned sender rules yet. Promoting or always ignoring a skipped
            row on Transactions saves its pattern here.
          </p>
        ) : (
          <div className="space-y-3">
            {policies.map((policy, idx) => (
              <SenderPolicyRow
                key={policy.id}
                policy={policy}
                showSeparator={idx > 0}
                isBusy={isPolicyBusy}
                isUpdating={
                  updatePolicyMutation.isPending &&
                  updatePolicyMutation.variables?.id === policy.id
                }
                isDeleting={
                  deletePolicyMutation.isPending &&
                  deletePolicyMutation.variables === policy.id
                }
                onToggleAction={(action) =>
                  updatePolicyMutation.mutate({ id: policy.id, action })
                }
                onDelete={() => deletePolicyMutation.mutate(policy.id)}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
