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
import { getErrorMessage } from "@/lib/errors"

const POLICY_ACTION_META = {
  ignore: {
    badgeLabel: "Always ignore",
    badgeVariant: "outline" as const,
    nextAction: "admit" as const,
    switchLabel: "Switch to Always import",
  },
  admit: {
    badgeLabel: "Always import",
    badgeVariant: "secondary" as const,
    nextAction: "ignore" as const,
    switchLabel: "Switch to Always ignore",
  },
}

function formatPolicyPatternLine(policy: SenderTriagePolicyView): string {
  const subjectPart = `Subject pattern: ${policy.subject_pattern || "(any)"}`
  return policy.body_cue
    ? `${subjectPart} · Body cue: ${policy.body_cue}`
    : subjectPart
}

function getPolicyMetadata(policy: SenderTriagePolicyView) {
  const actionMeta =
    policy.action === "ignore"
      ? POLICY_ACTION_META.ignore
      : POLICY_ACTION_META.admit
  return {
    ...actionMeta,
    showIgnoredCount: policy.action === "ignore" || policy.ignored_count > 0,
    patternLine: formatPolicyPatternLine(policy),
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

function resolvePolicyError(
  updateMutation: { isError: boolean; error: unknown },
  deleteMutation: { isError: boolean; error: unknown }
): string | null {
  if (updateMutation.isError) {
    return getErrorMessage(
      updateMutation.error,
      "Failed to update triage rule."
    )
  }
  if (deleteMutation.isError) {
    return getErrorMessage(
      deleteMutation.error,
      "Failed to delete triage rule."
    )
  }
  return null
}

function LearnedSenderPoliciesContent({
  isPending,
  isError,
  error,
  policies,
  isPolicyBusy,
  updatingPolicyId,
  deletingPolicyId,
  onToggleAction,
  onDelete,
}: {
  isPending: boolean
  isError: boolean
  error: unknown
  policies: readonly SenderTriagePolicyView[]
  isPolicyBusy: boolean
  updatingPolicyId: string | undefined
  deletingPolicyId: string | undefined
  onToggleAction: (id: string, action: "admit" | "ignore") => void
  onDelete: (id: string) => void
}) {
  if (isPending) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    )
  }

  if (isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>
          {getErrorMessage(error, "Failed to load learned triage policies.")}
        </AlertDescription>
      </Alert>
    )
  }

  if (policies.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No learned sender rules yet. Promoting or always ignoring a skipped row
        on Transactions saves its pattern here.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      {policies.map((policy, idx) => (
        <SenderPolicyRow
          key={policy.id}
          policy={policy}
          showSeparator={idx > 0}
          isBusy={isPolicyBusy}
          isUpdating={updatingPolicyId === policy.id}
          isDeleting={deletingPolicyId === policy.id}
          onToggleAction={(action) => onToggleAction(policy.id, action)}
          onDelete={() => onDelete(policy.id)}
        />
      ))}
    </div>
  )
}

function resolvePendingPolicyIds(
  updateMutation: { isPending: boolean; variables?: { id: string } },
  deleteMutation: { isPending: boolean; variables?: string }
) {
  return {
    updatingPolicyId: updateMutation.isPending
      ? updateMutation.variables?.id
      : undefined,
    deletingPolicyId: deleteMutation.isPending
      ? deleteMutation.variables
      : undefined,
  }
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
  const policyError = resolvePolicyError(
    updatePolicyMutation,
    deletePolicyMutation
  )
  const { updatingPolicyId, deletingPolicyId } = resolvePendingPolicyIds(
    updatePolicyMutation,
    deletePolicyMutation
  )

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

        <LearnedSenderPoliciesContent
          isPending={policiesQuery.isPending}
          isError={policiesQuery.isError}
          error={policiesQuery.error}
          policies={policies}
          isPolicyBusy={isPolicyBusy}
          updatingPolicyId={updatingPolicyId}
          deletingPolicyId={deletingPolicyId}
          onToggleAction={(id, action) =>
            updatePolicyMutation.mutate({ id, action })
          }
          onDelete={(id) => deletePolicyMutation.mutate(id)}
        />
      </CardContent>
    </Card>
  )
}
