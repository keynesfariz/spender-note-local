"use client"

import Link from "next/link"
import { useState } from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button, buttonVariants } from "@/components/ui/button"
import { type SavedSettingsView } from "@/lib/api/types.generated"
import { IgnoredEmailsSection } from "./ignored-emails-section"
import { LearnedSenderPoliciesSection } from "./learned-sender-policies-section"

export function TriageRulesTab({
  settings,
}: {
  settings: SavedSettingsView | undefined
}) {
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null)

  return (
    <div className="space-y-4">
      {recoveryMessage && (
        <Alert>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{recoveryMessage}</span>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/transactions?tab=skipped"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                View skipped emails
              </Link>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setRecoveryMessage(null)}
              >
                Dismiss
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      <LearnedSenderPoliciesSection onRecoveryMessage={setRecoveryMessage} />
      <IgnoredEmailsSection settings={settings} />
    </div>
  )
}
