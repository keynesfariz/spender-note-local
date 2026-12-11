"use client"

import {
  noop,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import { MoonIcon, SunIcon } from "lucide-react"
import { useTheme } from "next-themes"
import Link from "next/link"
import { usePathname } from "next/navigation"
import type { ReactNode } from "react"

import { BrandMark } from "@/components/brand-mark"
import { IconTooltip } from "@/components/icon-tooltip"
import { SyncToast } from "@/components/sync/sync-toast"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button, buttonVariants } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
import { accountOptionsQuery, accountsQuery } from "@/lib/api/accounts"
import { assistantThreadsQuery } from "@/lib/api/assistant"
import { categoriesQuery } from "@/lib/api/categories"
import {
  gmailStatusQuery,
  localeQuery,
  settingsQuery,
} from "@/lib/api/settings"
import { syncStatusQuery, triggerSyncApi } from "@/lib/api/sync"
import { tagsQuery } from "@/lib/api/tags"
import {
  DEFAULT_LEDGER_PARAMS,
  monthlySummaryQuery,
  transactionsQuery,
} from "@/lib/api/transactions"
import type { SyncStatusView } from "@/lib/api/types.generated"

const NAV_ITEMS = [
  { href: "/transactions", label: "Transactions" },
  // { href: "/assistant", label: "Assistant" },
  { href: "/accounts", label: "Accounts" },
  { href: "/categories", label: "Categories & Tags" },
  { href: "/settings", label: "Settings" },
]

const selectSyncRunning = (status: SyncStatusView) => status.isRunning

const ROUTE_PREFETCHERS: Record<string, (queryClient: QueryClient) => void> = {
  "/": (queryClient) => {
    void queryClient.query(monthlySummaryQuery()).catch(noop)
  },
  "/transactions": (queryClient) => {
    void queryClient.query(localeQuery()).catch(noop)
    void queryClient.query(transactionsQuery(DEFAULT_LEDGER_PARAMS)).catch(noop)
  },
  "/assistant": (queryClient) => {
    void queryClient.query(assistantThreadsQuery()).catch(noop)
  },
  "/import": (queryClient) => {
    void queryClient.query(localeQuery()).catch(noop)
    void queryClient.query(accountOptionsQuery()).catch(noop)
    void queryClient.query(categoriesQuery()).catch(noop)
    void queryClient.query(tagsQuery()).catch(noop)
  },
  "/accounts": (queryClient) => {
    void queryClient.query(localeQuery()).catch(noop)
    void queryClient.query(accountsQuery()).catch(noop)
  },
  "/categories": (queryClient) => {
    void queryClient.query(categoriesQuery()).catch(noop)
    void queryClient.query(tagsQuery()).catch(noop)
  },
  "/settings": (queryClient) => {
    void queryClient.query(settingsQuery()).catch(noop)
  },
}

function getSyncButtonLabel(
  isRunning: boolean | undefined,
  isPending: boolean
) {
  if (isRunning) return "Syncing..."
  if (isPending) return "Starting..."
  return "Sync now"
}

function ThemeToggleButton() {
  const { resolvedTheme, setTheme } = useTheme()
  return (
    <IconTooltip label="Toggle light and dark mode">
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-8 rounded-full"
        onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      >
        <MoonIcon className="dark:hidden" aria-hidden="true" />
        <SunIcon className="hidden dark:block" aria-hidden="true" />
        <span className="sr-only dark:hidden">Switch to dark mode</span>
        <span className="sr-only hidden dark:block">Switch to light mode</span>
      </Button>
    </IconTooltip>
  )
}

function AppHeaderNav({
  pathname,
  onPrefetch,
}: {
  pathname: string
  onPrefetch: (path: string) => void
}) {
  return (
    <div className="contents sm:flex sm:min-w-0 sm:items-center sm:gap-6">
      <Link
        href="/"
        onPointerEnter={() => onPrefetch("/")}
        onFocus={() => onPrefetch("/")}
        className="flex w-fit items-center gap-2 py-3 font-semibold tracking-tight text-primary"
        aria-current={pathname === "/" ? "page" : undefined}
      >
        <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
          <BrandMark className="size-4" />
        </span>
        CashNote
      </Link>
      <nav
        aria-label="Primary"
        className="col-span-2 row-start-2 flex min-w-0 items-center gap-1 overflow-x-auto pb-2 sm:pb-0"
      >
        {NAV_ITEMS.map((item) => {
          const active = pathname.startsWith(item.href)
          return (
            <Link
              key={item.href}
              href={item.href}
              onPointerEnter={() => onPrefetch(item.href)}
              onFocus={() => onPrefetch(item.href)}
              aria-current={active ? "page" : undefined}
              className={buttonVariants({
                variant: active ? "secondary" : "ghost",
                size: "sm",
              })}
            >
              {item.label}
            </Link>
          )
        })}
      </nav>
    </div>
  )
}

function GmailExpiredBanner({ isExpired }: { isExpired: boolean }) {
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 pt-4 sm:px-6">
      {isExpired && (
        <Alert>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>
              Gmail authorization has expired. Reconnect your account to
              continue syncing.
            </span>
            <a
              href="/api/gmail/auth"
              className={buttonVariants({ size: "sm" })}
            >
              Reconnect Gmail
            </a>
          </AlertDescription>
        </Alert>
      )}
    </div>
  )
}

function LegacyDatabaseBanner({ warning }: { warning?: string }) {
  if (!warning) {
    return null
  }
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 pt-4 sm:px-6">
      <Alert>
        <AlertDescription>{warning}</AlertDescription>
      </Alert>
    </div>
  )
}

function useTriggerSyncMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => triggerSyncApi(),
    onMutate: () => toast.close("sync-start-error"),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["sync-status"] })
    },
    onError: (err) => {
      toast.add({
        id: "sync-start-error",
        title: "Could not start sync",
        type: "error",
        priority: "high",
        timeout: 0,
        description: err instanceof Error ? err.message : undefined,
        data: {
          details: (
            <Link href="/settings" className="text-sm text-link underline">
              Open Settings
            </Link>
          ),
        },
      })
    },
  })
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const queryClient = useQueryClient()

  const gmailQuery = useQuery(gmailStatusQuery())
  const { data: isSyncRunning } = useQuery({
    ...syncStatusQuery(),
    select: selectSyncRunning,
  })
  const syncMutation = useTriggerSyncMutation()

  const prefetchRoute = (path: string) => {
    ROUTE_PREFETCHERS[path]?.(queryClient)
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
        <div className="mx-auto grid max-w-6xl grid-cols-[1fr_auto] items-center gap-x-4 px-4 sm:flex sm:h-16 sm:justify-between sm:px-6">
          <AppHeaderNav pathname={pathname} onPrefetch={prefetchRoute} />

          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggleButton />
            <Button
              size="sm"
              disabled={isSyncRunning || syncMutation.isPending}
              onClick={() => syncMutation.mutate()}
            >
              {getSyncButtonLabel(isSyncRunning, syncMutation.isPending)}
            </Button>
          </div>
        </div>
      </header>

      <GmailExpiredBanner isExpired={gmailQuery.data?.status === "expired"} />
      <LegacyDatabaseBanner
        warning={gmailQuery.data?.legacy_database_warning}
      />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
      <SyncToast />
    </div>
  )
}
