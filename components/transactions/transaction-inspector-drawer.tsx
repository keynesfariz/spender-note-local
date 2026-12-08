"use client"

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { useLayoutEffect, useRef, useState } from "react"

import { DetailDrawerContent } from "@/components/detail-drawer-content"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Drawer, DrawerFooter } from "@/components/ui/drawer"
import { type AccountOption } from "@/lib/api/types.generated"
import {
  type NavigationGuard,
  type Review,
  InspectorBody,
} from "./transaction-inspector-form"
import { type ReviewDirection } from "@/hooks/use-transaction-review"

function InspectorNavigationFooter({
  navigationRef,
  review,
  onNavigate,
}: {
  navigationRef: React.RefObject<HTMLElement | null>
  review: Review
  onNavigate: (direction: ReviewDirection) => void
}) {
  return (
    <DrawerFooter className="border-t px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
      <nav
        ref={navigationRef}
        tabIndex={-1}
        aria-label="Transaction navigation"
        className="grid w-full grid-cols-2 gap-2"
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full aria-disabled:opacity-50"
          disabled={!review.previous || review.pending}
          focusableWhenDisabled
          onClick={() => onNavigate("previous")}
        >
          <ChevronLeftIcon aria-hidden="true" data-icon="inline-start" />
          Previous
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full aria-disabled:opacity-50"
          disabled={!review.next || review.pending}
          focusableWhenDisabled
          onClick={() => onNavigate("next")}
        >
          Next
          <ChevronRightIcon aria-hidden="true" data-icon="inline-end" />
        </Button>
      </nav>
      {review.error ? (
        <p role="alert" className="text-center text-sm text-destructive">
          {review.error}
        </p>
      ) : null}
    </DrawerFooter>
  )
}

function DiscardChangesDialog({
  discardDirection,
  onCancel,
  onConfirm,
}: {
  discardDirection: ReviewDirection | null
  onCancel: () => void
  onConfirm: (direction: ReviewDirection) => void
}) {
  return (
    <AlertDialog
      open={discardDirection !== null}
      onOpenChange={(open) => {
        if (!open) onCancel()
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
          <AlertDialogDescription>
            Your changes to this transaction will be lost if you move on.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep editing</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              if (discardDirection) onConfirm(discardDirection)
            }}
          >
            Discard and move
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function TransactionInspectorDrawer({
  review,
  accounts,
  localCurrency,
  timezone,
  onTransactionMutated,
}: {
  review: Review
  accounts: AccountOption[]
  localCurrency: string
  timezone: string | null | undefined
  onTransactionMutated?: () => void
}) {
  const { transactionId } = review
  const navigationGuard = useRef<NavigationGuard>(null)
  const navigation = useRef<HTMLElement>(null)
  const previousTransactionId = useRef(transactionId)
  const [discard, setDiscard] = useState<{
    id: string
    direction: ReviewDirection
  } | null>(null)
  const discardDirection =
    discard?.id === transactionId ? discard.direction : null

  useLayoutEffect(() => {
    const previousId = previousTransactionId.current
    previousTransactionId.current = transactionId
    if (
      transactionId &&
      previousId &&
      transactionId !== previousId &&
      !navigation.current?.contains(document.activeElement)
    ) {
      navigation.current?.focus({ preventScroll: true })
    }
  }, [transactionId])

  function navigate(direction: ReviewDirection) {
    if (!transactionId || navigationGuard.current?.busy) return
    if (navigationGuard.current?.hasDraft) {
      setDiscard({ id: transactionId, direction })
      return
    }
    void review.navigate(direction)
  }

  return (
    <Drawer
      swipeDirection="right"
      open={transactionId !== null}
      onOpenChange={(open) => {
        if (!open) {
          setDiscard(null)
          review.close()
        }
      }}
    >
      <DetailDrawerContent
        title="Transaction details"
        scrollResetKey={transactionId}
        footer={
          <InspectorNavigationFooter
            navigationRef={navigation}
            review={review}
            onNavigate={navigate}
          />
        }
      >
        {transactionId && (
          <InspectorBody
            key={transactionId}
            transactionId={transactionId}
            accounts={accounts}
            localCurrency={localCurrency}
            timezone={timezone}
            onTransactionMutated={onTransactionMutated}
            review={review}
            navigationGuard={navigationGuard}
          />
        )}
        <DiscardChangesDialog
          discardDirection={discardDirection}
          onCancel={() => setDiscard(null)}
          onConfirm={(direction) => {
            setDiscard(null)
            void review.navigate(direction)
          }}
        />
      </DetailDrawerContent>
    </Drawer>
  )
}
