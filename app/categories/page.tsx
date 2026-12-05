import { Suspense } from "react"

import { CategoriesTagsView } from "@/components/categories/categories-tags-view"
import { Skeleton } from "@/components/ui/skeleton"

export default function CategoriesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-48" />}>
      <CategoriesTagsView />
    </Suspense>
  )
}
