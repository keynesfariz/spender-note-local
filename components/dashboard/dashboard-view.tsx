"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { parseAsString, useQueryStates } from "nuqs"
import { useCallback, useMemo, useState } from "react"

import { PageLayout } from "@/components/PageLayout"
import { buttonVariants } from "@/components/ui/button"
import { accountOptionsQuery } from "@/lib/api/accounts"
import { categoriesQuery } from "@/lib/api/categories"
import { tagsQuery } from "@/lib/api/tags"
import { monthlySummaryQuery } from "@/lib/api/transactions"
import {
  buildAccountTypesById,
  DEFAULT_DASHBOARD_FLOW_MODE,
  formatTransactionsHref,
  resolveFilterSelection,
  resolveSummaryMeta,
  type DashboardFlowMode,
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

  const filters = useMemo(
    () =>
      resolveFilterSelection(categories.data, tags.data, {
        category: urlState.category,
        tag: urlState.tag,
      }),
    [categories.data, tags.data, urlState.category, urlState.tag]
  )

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

  const accountTypesById = useMemo(
    () => buildAccountTypesById(accounts.data),
    [accounts.data]
  )

  return {
    selectedMonth,
    categories: categories.data,
    tags: tags.data,
    ...filters,
    summaryQuery,
    activeMonth,
    isConfigured,
    accountTypesById,
  }
}

export function DashboardView() {
  const [flowMode, setFlowMode] = useState<DashboardFlowMode>(
    DEFAULT_DASHBOARD_FLOW_MODE
  )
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

  const transactionsHref = useMemo(
    () => buildTransactionsHref(),
    [buildTransactionsHref]
  )

  const handleUpdateUrl = useCallback(
    (patch: { month?: string | null; category?: string; tag?: string }) => {
      void setUrlState(patch)
    },
    [setUrlState]
  )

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
          flowMode={flowMode}
          onFlowModeChange={setFlowMode}
          activeMonth={activeMonth}
          selectedMonth={selectedMonth}
          categories={categories}
          tags={tags}
          categoryId={categoryId}
          tagId={tagId}
          hasActiveFilters={hasActiveFilters}
          onUpdateUrl={handleUpdateUrl}
        />
      )}

      <DashboardBody
        summaryQuery={summaryQuery}
        flowMode={flowMode}
        onFlowModeChange={setFlowMode}
        transactionsHref={transactionsHref}
        activeFilterLabels={activeFilterLabels}
        buildTransactionsHref={buildTransactionsHref}
        accountTypesById={accountTypesById}
      />
    </PageLayout>
  )
}
