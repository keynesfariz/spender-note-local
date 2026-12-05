import { DashboardView } from "@/components/dashboard/dashboard-view"
import { Skeleton } from "@/components/ui/skeleton"
import { Suspense } from "react"

export default function SpendingPage() {
  return (
    <Suspense fallback={<Skeleton className="h-48" />}>
      <DashboardView />
    </Suspense>
  )
}
