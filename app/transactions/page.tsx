import { Suspense } from "react"

import { TransactionsView } from "@/components/transactions/transactions-view"
import { Skeleton } from "@/components/ui/skeleton"

export default function TransactionsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-48" />}>
      <TransactionsView />
    </Suspense>
  )
}
