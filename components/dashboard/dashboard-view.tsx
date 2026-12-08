"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { parseAsString, useQueryStates } from "nuqs"
import { useCallback } from "react"

import { PageLayout } from "@/components/PageLayout"
import { buttonVariants } from "@/components/ui/button"
import { accountOptionsQuery } from "@/lib/api/accounts"
import { categoriesQuery } from "@/lib/api/categories"
import { tagsQuery } from "@/lib/api/tags"
import { monthlySummaryQuery } from "@/lib/api/transactions"
import {
  buildAccountTypesById,
  formatTransactionsHref,
  resolveFilterSelection,
  resolveSummaryMeta,
  type TransactionsHrefOverrides,
} from "./dashboard-view-helpers"
import { DashboardBody, SpendingFiltersBar } from "./dashboard-view-sections"

function useDashboardData(urlState: {
  month: string | null
  category: string
  tag: string
}) {
  const selectedMonth = urlState.month ?? undefined
  const categories = useQuery(categoriesQuery())
  const tags = useQuery(tagsQuery())
  const accounts = useQuery(accountOptionsQuery())

  const filters = resolveFilterSelection(categories.data, tags.data, urlState)

  const summaryQuery = useQuery({
    ...monthlySummaryQuery(selectedMonth, {
      category: filters.categoryName,
      tag: filters.tagId,
    }),
    placeholderData: keepPreviousData,
  })

  const { activeMonth, isConfigured } = resolveSummaryMeta(
    selectedMonth,
    summaryQuery.data
  )

  return {
    selectedMonth,
    categories: categories.data,
    tags: tags.data,
    ...filters,
    summaryQuery,
    activeMonth,
    isConfigured,
    accountTypesById: buildAccountTypesById(accounts.data),
  }
}

export function DashboardView() {
  const [urlState, setUrlState] = useQueryStates({
    month: parseAsString,
    category: parseAsString.withDefault(""),
    tag: parseAsString.withDefault(""),
  })

  const {
    selectedMonth,
    categories,
    tags,
    categoryId,
    categoryName,
    tagId,
    summaryQuery,
    activeMonth,
    isConfigured,
    hasActiveFilters,
    accountTypesById,
    activeFilterLabels,
  } = useDashboardData(urlState)

  const buildTransactionsHref = useCallback(
    (overrides?: TransactionsHrefOverrides) =>
      formatTransactionsHref(
        { activeMonth, category: categoryName, tag: tagId },
        overrides
      ),
    [activeMonth, categoryName, tagId]
  )

  const transactionsHref = buildTransactionsHref()

  return (
    <PageLayout
      title="Monthly Spending"
      subtitle="Track spending across synced emails and manual entries."
      actions={
        isConfigured ? (
          <Link
            href={transactionsHref}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            View transactions
          </Link>
        ) : undefined
      }
    >
      {isConfigured && (
        <SpendingFiltersBar
          activeMonth={activeMonth}
          selectedMonth={selectedMonth}
          categories={categories}
          tags={tags}
          categoryId={categoryId}
          tagId={tagId}
          hasActiveFilters={hasActiveFilters}
          onUpdateUrl={(patch) => void setUrlState(patch)}
        />
      )}

      <DashboardBody
        summaryQuery={summaryQuery}
        transactionsHref={transactionsHref}
        activeFilterLabels={activeFilterLabels}
        buildTransactionsHref={buildTransactionsHref}
        accountTypesById={accountTypesById}
      />
    </PageLayout>
  )
}
