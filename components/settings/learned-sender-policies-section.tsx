"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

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

type PolicyActionState = {
  pendingPolicyId: string | null
  policyError: string | null
}

const INITIAL_POLICY_ACTION_STATE: PolicyActionState = {
  pendingPolicyId: null,
  policyError: null,
}

function policyActionBadgeLabel(action: SenderTriagePolicyView["action"]) {
  return action === "admit" ? "Always import" : "Always ignore"
}

export function LearnedSenderPoliciesSection({
  onRecoveryMessage,
}: {
  onRecoveryMessage: (message: string | null) => void
}) {
  const queryClient = useQueryClient()
  const [actionState, setActionState] = useState<PolicyActionState>(
    INITIAL_POLICY_ACTION_STATE
  )

  const { pendingPolicyId, policyError } = actionState
  const policiesQuery = useQuery(triagePoliciesQuery())

  const updatePolicyMutation = useMutation({
    mutationFn: (vars: { id: string; action: "admit" | "ignore" }) =>
      updateTriagePolicyApi(vars.id, { action: vars.action }),
    onMutate: (vars) => {
      setActionState({
        pendingPolicyId: vars.id,
        policyError: null,
      })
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
    onError: (err) => {
      setActionState((prev) => ({
        ...prev,
        policyError:
          err instanceof Error ? err.message : "Failed to update triage rule.",
      }))
    },
    onSettled: () => {
      setActionState((prev) => ({ ...prev, pendingPolicyId: null }))
    },
  })

  const deletePolicyMutation = useMutation({
    mutationFn: deleteTriagePolicyApi,
    onMutate: (id) => {
      setActionState({
        pendingPolicyId: id,
        policyError: null,
      })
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
    onError: (err) => {
      setActionState((prev) => ({
        ...prev,
        policyError:
          err instanceof Error ? err.message : "Failed to delete triage rule.",
      }))
    },
    onSettled: () => {
      setActionState((prev) => ({ ...prev, pendingPolicyId: null }))
    },
  })

  const policies = policiesQuery.data ?? []
  const isPolicyBusy = pendingPolicyId !== null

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
              {policiesQuery.error instanceof Error
                ? policiesQuery.error.message
                : "Failed to load learned triage policies."}
            </AlertDescription>
          </Alert>
        ) : policies.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No learned sender rules yet. Promoting or always ignoring a skipped
            row on Transactions saves its pattern here.
          </p>
        ) : (
          <div className="space-y-3">
            {policies.map((policy, idx) => {
              const nextAction =
                policy.action === "ignore" ? "admit" : "ignore"
              const switchLabel =
                policy.action === "ignore"
                  ? "Switch to Always import"
                  : "Switch to Always ignore"
              const showIgnoredCount =
                policy.action === "ignore" || policy.ignored_count > 0

              return (
                <div key={policy.id}>
                  {idx > 0 && <Separator className="mb-3" />}
                  <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-foreground">
                          {policy.sender_email}
                        </span>
                        <Badge
                          variant={
                            policy.action === "admit" ? "secondary" : "outline"
                          }
                        >
                          {policyActionBadgeLabel(policy.action)}
                        </Badge>
                        {showIgnoredCount && (
                          <Badge variant="outline">
                            {policy.ignored_count} ignored
                          </Badge>
                        )}
                        {policy.ghost_count > 0 && (
                          <Badge variant="outline">
                            {policy.ghost_count} skipped
                          </Badge>
                        )}
                      </div>
                      <p className="font-mono text-xs wrap-break-word text-muted-foreground">
                        Subject pattern: {policy.subject_pattern || "(any)"}
                        {policy.body_cue
                          ? ` · Body cue: ${policy.body_cue}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isPolicyBusy}
                        onClick={() =>
                          updatePolicyMutation.mutate({
                            id: policy.id,
                            action: nextAction,
                          })
                        }
                      >
                        {pendingPolicyId === policy.id
                          ? "Updating..."
                          : switchLabel}
                      </Button>

                      <AlertDialog>
                        <AlertDialogTrigger
                          render={
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              disabled={isPolicyBusy}
                            />
                          }
                        >
                          Delete
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>
                              Delete learned rule for {policy.sender_email}?
                            </AlertDialogTitle>
                            <AlertDialogDescription>
                              Future matching emails will be evaluated without
                              this rule. Existing imported transactions are
                              never deleted.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel disabled={isPolicyBusy}>
                              Cancel
                            </AlertDialogCancel>
                            <AlertDialogAction
                              variant="destructive"
                              disabled={isPolicyBusy}
                              onClick={() =>
                                deletePolicyMutation.mutate(policy.id)
                              }
                            >
                              {pendingPolicyId === policy.id
                                ? "Deleting..."
                                : "Delete rule"}
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
