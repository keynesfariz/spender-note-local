---
title: Transactions Type Filter, Sorting, and Row Visual Distinction - Plan
type: feat
date: 2026-12-23
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Transactions Type Filter, Sorting, and Row Visual Distinction - Plan

## Goal Capsule

- **Objective:** Users reviewing `/transactions` can isolate expenses, income, or transfers in one click, sort the full filtered ledger by date or amount, and tell all three transaction types apart at a glance in both light and dark modes.
- **Means:** Wire an inline Type select and Sort select into the Transactions toolbar backed by existing URL/API filtering plus an allowlisted server-side `sort` parameter (KTD1, KTD2, KTD3, KTD4), and replace the plain kind badge in `TransactionRow` with a compact directional icon and dedicated signed, color-coded amount styling (KTD5, KTD6).
- **Authority hierarchy:** Product Contract `R<N>` entries own user-facing behavior; Planning Contract `KTD<N>` entries own implementation mechanisms within those constraints; Implementation Units execute both without overriding either.
- **Execution profile:** Single PR, Standard depth, 4 dependency-ordered units (`U1`–`U4`).
- **Stop conditions:** Stop and surface to the user if adding semantic `--expense` / `--income` tokens collides with `DESIGN.md`'s Account Tint Rule (`--wallet` / `--credit`), if `TestSQLExplainQueryPlans` regresses on default date-ordered queries, or if `bun run lint` (Fallow `CC <= 4`) cannot be satisfied without changing behavior.
- **Completion owner:** `ce-work` (or an implementing developer) executes `U1`–`U4`, passes the Verification Contract, and satisfies the Definition of Done.

---

## Product Contract

### Summary

Add inline Type and Sort dropdowns to the Transactions toolbar, wire server-side date and amount sorting across the full filtered ledger and inspector neighbor stepping, and update `TransactionRow` to distinguish expenses, income, and transfers with a compact directional icon and signed, color-coded amounts.

### Problem Frame

Scanning and auditing the Transactions ledger currently requires reading every row's plain outline badge because expenses, income, and transfers share identical badge styling and unsigned default-ink amounts. Although the ledger URL state and backend endpoint already accept a transaction type filter, the Transactions toolbar offers no control to narrow the list by type. In addition, the list is locked to newest-first chronological order, making it slow to locate the largest or smallest transactions in a period.

### Key Decisions

- **All three ledger kinds in scope** — Cover `Expense`, `Income`, and `Transfer` in both the type filter and row styling so transfers appearing in the same ledger remain filterable and visually consistent (session-settled: user-directed — chosen over Expense/Income-only: transfers share the same list and existing `type` URL/API parameter already supports all three). Governs R1, R6, R7.
- **Inline Type dropdown beside Category** — Expose the Type filter as a top-level select in the main toolbar rather than segmented pills or a hidden Filters popover item (session-settled: user-directed — chosen over segmented pills above the toolbar and the Filters popover: keeps one-click access without adding a second toolbar row). Governs R1, R2.
- **Directional icon + signed color-coded amount, no kind badge** — Replace the plain outline kind badge in `TransactionRow` with a compact directional icon beside the title paired with a signed, color-coded amount (session-settled: user-directed — chosen over keeping text kind badges or amount-only styling: reduces badge clutter while keeping type scannable from both sides of the row). Governs R6, R7, R8.
- **Color-coded negative expenses** — Style Expense amounts with a minus sign (`−`) in muted red/rose ink, Income with a plus sign (`+`) in green/teal ink, and Transfer in muted neutral ink (session-settled: user-directed — chosen over quiet default-ink expenses: makes inflows and outflows stand out immediately during review). Governs R7, R9.
- **Four server-side sort options with raw magnitude ordering** — Offer `Newest first` (default), `Oldest first`, `Largest amount`, and `Smallest amount` in an inline toolbar select, sorting by stored `amount_minor` across the full filtered result set with newest date breaking ties and no currency conversion. Governs R3, R4, R5.

### Requirements

**Type Filtering**

- R1. The Transactions toolbar includes an inline `Type` select beside `Category` offering `All types` (default), `Expense`, `Income`, and `Transfer`, synced bidirectionally with the `type` URL query parameter.
- R2. Selecting a type resets pagination to page 1, clears row selection, reveals the toolbar `Reset` button, and clears back to `All types` when `Reset` is clicked.

**Ledger Sorting**

- R3. The Transactions toolbar includes a compact `Sort` select offering `Newest first` (default), `Oldest first`, `Largest amount`, and `Smallest amount`, synced with the `sort` URL query parameter (omitted from the URL when set to the default `Newest first`).
- R4. Changing the sort order sorts the entire filtered ledger server-side (not just the current page), resets pagination to page 1, clears row selection, leaves the `Skipped` tab order unchanged, and resets back to `Newest first` when toolbar `Reset` is clicked.
- R5. Amount sorting orders rows by stored amount magnitude (`amount_minor`) regardless of transaction kind, breaking ties by newest occurrence date, creation time, and ID, without currency conversion; opening the Transaction Inspector while sorted steps Previous/Next neighbors in the active sort order.

**Transaction Row Visual Distinction**

- R6. `TransactionRow` removes the plain outline kind text badge and displays a compact directional icon beside the transaction title distinguishing `Expense`, `Income`, and `Transfer`, with a hover tooltip naming the kind and `aria-hidden="true"` so existing screen-reader labels remain concise.
- R7. `TransactionRow` displays signed, color-coded amounts: `Expense` with a minus prefix (`−`, U+2212) in muted red/rose ink, `Income` with a plus prefix (`+`) in green/teal ink, and `Transfer` unsigned in muted neutral ink (preserving `A → B` formatting for cross-currency transfers).
- R8. Removing the kind badge preserves accessible kind identification on each row's checkbox and inspect button `aria-label` attributes using unsigned formatted amounts.
- R9. Transaction-type ink colors are defined as dedicated semantic tokens supporting both light and dark modes (including contrast on selected rows) and never reuse the wallet mint (`--wallet`) or credit-card peach (`--credit`) account tint roles defined in `DESIGN.md`.

### Acceptance Examples

- AE1. **Toolbar Reset vs. empty-state Reset filters**
  - **Covers:** R2, R4
  - **Given:** The Transactions page is on an empty date range with no narrowing filters active, and the user switches `Sort` to `Largest amount`.
  - **When:** The toolbar and empty ledger state render.
  - **Then:** The toolbar `Reset` button is visible (and resets `Sort` to `Newest first`), while the empty-state `Reset filters` button stays hidden because sorting alone cannot empty a date range.
- AE2. **Type filter URL sync and Reset**
  - **Covers:** R1, R2
  - **Given:** The user navigates to `/transactions?type=income` (e.g., via an assistant deep link) or picks `Income` in the inline Type select.
  - **When:** The list renders and the user clicks toolbar `Reset`.
  - **Then:** Only income rows appear with `Income` shown as the closed trigger label (never raw `"income"`), and clicking `Reset` clears `type` from the URL and restores all kinds on page 1.
- AE3. **Cross-currency transfer row and amount sort tiebreaker**
  - **Covers:** R5, R6, R7, R8
  - **Given:** A cross-currency transfer (`Rp 500.000 → $32.00`), an expense (`Rp 500.000`, newer), and an income (`Rp 500.000`, older) exist in the range.
  - **When:** The user selects `Largest amount`.
  - **Then:** All three tie on `amount_minor` and order newest-first by occurrence date; the expense shows `−Rp 500.000` in expense ink, the income shows `+Rp 500.000` in income ink, and the transfer shows `Rp 500.000 → $32.00` in muted ink with a transfer directional icon and no outline kind badge.
- AE4. **Inspector neighbor stepping while sorted**
  - **Covers:** R5
  - **Given:** The ledger is sorted by `Smallest amount` (`amount_asc`) and the user opens the second row in the Transaction Inspector.
  - **When:** The user steps Previous and Next.
  - **Then:** Previous navigates to the smaller-amount row (or newer tie) and Next navigates to the larger-amount row (or older tie), matching the visible list order.

### Scope Boundaries

- **Out of scope:** Multi-select type filtering (e.g., Expense + Transfer together); sorting by category, account, or remark; currency-converted amount normalization when sorting mixed currencies; changing transaction-type styling on other views (Transaction Inspector drawer header, Import preview rows, Skipped tab, Dashboard charts/summaries).
- **Considered and not built:** A dedicated SQLite index leading on `amount_minor` is not added in this plan because personal ledgers filter by date range by default and SQLite temp B-tree sorting over a filtered slice is fast; revisit with a trailing-column index (avoiding `INCLUDE`, which bundled SQLite 3.41.2 rejects) only if the 50k-row fixture benchmark shows user-visible latency.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Allowlisted `sort` parameter with typed `ValidationError`** — Define canonical sort keys `newest` (default / empty), `oldest`, `amount_desc`, and `amount_asc` across `nuqs`, `lib/transaction-ledger.ts`, `lib/api/transactions.ts`, `internal/httpx/route.go`, and `internal/domain/`. Validate via an explicit Go `switch` returning `&ValidationError{Message: "Invalid transaction sort."}` so both `GET /api/transactions` and `GET /api/transactions/[id]` return HTTP 400 (not 500) on unknown values. Governs R3, R4, R5.
- KTD2. **Keep `sort` omitted (`undefined`) when default for prefetch cache parity** — `useLedgerQueryState` parses `sort` with `parseAsStringLiteral(TRANSACTION_SORT_VALUES).withDefault("newest")` and `buildLedgerParams` maps `"newest"` to `sort: undefined`, preserving exact TanStack Query cache-key parity with `DEFAULT_LEDGER_PARAMS` prefetched in `components/app-shell.tsx`. Governs R3, R4.
- KTD3. **Preserve `CROSS JOIN categories` and align inspector keyset queries for all 4 sorts** — Keep `CROSS JOIN categories` in `fetchTransactionPageRows` so `newest` (forward) and `oldest` (reverse) stay on `idx_transactions_page_order` with zero temp B-tree; extend `resolveTransactionNeighbors` and `useNeighborScope` to accept `sort` using matching 3-column (`newest`/`oldest`) and 4-column (`amount_desc`, mixed-direction `amount_asc`) keyset comparisons. Governs R4, R5.
- KTD4. **Single-array Base UI `<Select items={...}>` and split `Reset` vs. empty-state `Reset filters` checks** — Drive both the inline `Type` and `Sort` selects from single `readonly { value, label }[]` constants passed to both `<Select items={...}>` and `<SelectItem>` (preventing raw enum strings in closed triggers, per `docs/solutions/ui-bugs/base-ui-select-items-label-resolution.md`). Keep `hasActiveTransactionFilters` scoped to narrowing filters (including `type`, excluding `sort`) for empty-state `Reset filters`, while showing toolbar `Reset` whenever `hasActiveFilters || sort !== "newest"`. Governs R1, R2, R3, R4.
- KTD5. **Dedicated signed amount helper + lookup-map row presentation (`CC <= 4`)** — Add `formatSignedTransactionAmount` in `lib/format.ts` (leaving `formatTransactionAmount` unsigned for `TransactionInspectorHeader` and `TransactionRow` `aria-label` strings), and drive `TransactionRow`'s directional icon, tooltip label, and amount ink class from a static `Record<TransactionKind, ...>` lookup map so every modified TypeScript/React function stays at cyclomatic complexity `CC <= 4` for the Fallow lint gate (`docs/solutions/workflow-issues/fallow-estimated-crap-flags-cc5-without-coverage.md`). Governs R6, R7, R8.
- KTD6. **Dedicated `--expense` and `--income` semantic CSS tokens** — Define `--expense` and `--income` in `:root` and `.dark` inside `app/globals.css` (mapped in `@theme inline` as `--color-expense` / `--color-income`) using muted rose/red and distinct emerald/teal hues separate from `--wallet` (`--mint`), `--credit` (`--peach`), and `--primary`, using `text-muted-foreground` for transfer amounts (`docs/solutions/design-patterns/shared-light-dark-color-roles.md`). Governs R7, R9.

### System-Wide Impact

- **Inspector sequential review (`hooks/use-transaction-review.ts`, `internal/domain/transaction_inspector.go`):** Forwarding `sort` through `useNeighborScope` and `TransactionInspectorScope` keeps Previous/Next drawer navigation consistent with the sorted ledger without affecting chronological default callers.
- **Route prefetch cache (`components/app-shell.tsx`):** Keeping `sort: undefined` when `"newest"` ensures navigating to `/transactions` continues to hit the prefetched `DEFAULT_LEDGER_PARAMS` query cache.
- **SQLite query plans (`internal/domain/sql_explain_test.go`):** Default `newest` and `oldest` continue to use `idx_transactions_page_order` with no temp B-tree; amount-sorted queries use `USE TEMP B-TREE FOR ORDER BY` over the filtered slice and do not alter any existing `explainCases()` guard.
- **Fallow static audit (`bun run lint`):** Because Fallow computes unmeasured CRAP from cyclomatic complexity (`CC >= 5` fails), lookup maps and small pure helpers keep all touched frontend files compliant without suppressions.

### Sources & Research

- `components/transactions/transactions-view-hooks.ts` — `useLedgerQueryState` (`nuqs`), `hasActiveTransactionFilters`, `reviewScope`
- `components/transactions/transaction-list-filters.tsx` — `CategoryFilterSelect` borderless inline trigger pattern, `ExtraFiltersPopover`, `hasAnyFilter`
- `components/transactions/transaction-row.tsx` — current outline kind badge, `formatTransactionAmount`, accessible labels
- `lib/transaction-ledger.ts`, `lib/api/transactions.ts`, `components/app-shell.tsx` — `DEFAULT_LEDGER_PARAMS`, `buildLedgerParams`, `appendTransactionFilterParams`
- `internal/httpx/route.go`, `internal/domain/transactions.go`, `internal/domain/transaction_inspector.go` — `ParseListTransactionsParams`, `fetchTransactionPageRows`, `resolveTransactionNeighbors`
- `DESIGN.md` — Account Tint Rule (`--wallet` / `--credit` exclusivity) and token usage rules
- `docs/solutions/ui-bugs/base-ui-select-items-label-resolution.md` — required Base UI `<Select items={...}>` pattern
- `docs/solutions/design-patterns/shared-light-dark-color-roles.md` — shared light/dark semantic color role conventions
- `docs/solutions/database-issues/sqlite-covering-indexes-and-query-plan-guards.md` — `CROSS JOIN` fence and `TestSQLExplainQueryPlans` constraints
- `docs/solutions/workflow-issues/fallow-estimated-crap-flags-cc5-without-coverage.md` — `CC <= 4` constraint for `bun run lint`

---

## Implementation Units

### U1. Backend List & Inspector Sort Support

- **Goal:** Support allowlisted `sort` (`newest`, `oldest`, `amount_desc`, `amount_asc`) in `GET /api/transactions` and `GET /api/transactions/[id]` neighbor resolution with typed validation errors.
- **Requirements:** R4, R5
- **Dependencies:** None
- **Files:**
  - Modify: `internal/httpx/route.go`
  - Modify: `internal/domain/transactions.go`
  - Modify: `internal/domain/transaction_inspector.go`
  - Test: `internal/domain/transactions_filters_test.go` (verifies list ordering, tiebreakers, pagination, and validation across SQLite)
  - Test: `internal/domain/transaction_inspector_test.go` (verifies neighbor stepping under all 4 sort modes; misses frontend scope wiring)
  - Test: `internal/domain/sql_explain_test.go` (verifies `newest` and `oldest` stay on `idx_transactions_page_order` with no temp B-tree)
- **Approach:**
  1. Add `Sort string` to `ListTransactionsParams` and parse `strings.TrimSpace(q.Get("sort"))` inside `ParseListTransactionsParams` in `internal/httpx/route.go` so both list and inspector routes inherit it.
  2. Add a small allowlist helper in `internal/domain/transactions.go` per KTD1 returning the SQL `ORDER BY` clause (defaulting `""` and `"newest"` to `t.occurred_at_utc DESC, t.created_at_utc DESC, t.id DESC`; `"oldest"` to `ASC` on all three; `"amount_desc"` to `t.amount_minor DESC, t.occurred_at_utc DESC, t.created_at_utc DESC, t.id DESC`; `"amount_asc"` to `t.amount_minor ASC, t.occurred_at_utc DESC, t.created_at_utc DESC, t.id DESC`) or `&ValidationError{Message: "Invalid transaction sort."}`. Validate before querying in `ListTransactions` and preserve `CROSS JOIN categories` in `fetchTransactionPageRows` per KTD3.
  3. Extend `resolveTransactionNeighbors` in `internal/domain/transaction_inspector.go` to validate `params.Sort` and select the matching keyset predicate and `ORDER BY` for `prev` and `next` rows (handling the mixed-direction tiebreaker on `amount_asc` where `amount_minor` ascends while `(occurred_at_utc, created_at_utc, id)` descends).
- **Patterns to follow:** Existing `params.Kind` / `params.SourceType` allowlist validation in `buildTransactionFilterClause` (`internal/domain/transactions.go`), `&ValidationError{...}` usage in `internal/domain/`, and existing keyset queries in `resolveTransactionNeighbors`.
- **Test scenarios:**
  - Happy path: `ListTransactions` with `Sort: ""` and `Sort: "newest"` returns rows ordered newest-first; `Sort: "oldest"` returns oldest-first; `Sort: "amount_desc"` returns largest `amount_minor` first across mixed kinds; `Sort: "amount_asc"` returns smallest `amount_minor` first across mixed kinds.
  - Edge cases: Equal `amount_minor` rows under both `amount_desc` and `amount_asc` break ties by `(occurred_at_utc DESC, created_at_utc DESC, id DESC)`; pagination (`page=1` vs `page=2`) under `amount_desc` and `amount_asc` produces disjoint, globally ordered slices.
  - Error path: Unknown `sort` value (e.g., `"amount"`, `"occurred_at_utc DESC"`) returns a `*ValidationError` from both `ListTransactions` and `GetTransactionInspector` (mapping to HTTP 400).
  - Integration: Covers AE4. `GetTransactionInspector` with `Sort: "oldest"`, `"amount_desc"`, and `"amount_asc"` (including equal-amount ties) returns `Neighbors.PreviousID` and `Neighbors.NextID` matching the exact list order from `ListTransactions`.
  - Query plan: `TestSQLExplainQueryPlans` confirms `newest` and `oldest` use `idx_transactions_page_order` without `USE TEMP B-TREE FOR ORDER BY`.
- **Verification:** `go test ./...` passes with all new sort, neighbor, and explain assertions green.

### U2. Frontend Ledger State, API Param Plumbing, and Signed Amount Helper

- **Goal:** Add URL-synced `sort` state, API serialization, inspector neighbor scope forwarding, and a dedicated signed amount formatter without altering default prefetch cache keys or unsigned inspector/aria labels.
- **Requirements:** R1, R2, R3, R4, R5, R7, R8
- **Dependencies:** U1
- **Files:**
  - Modify: `lib/transaction-ledger.ts`
  - Modify: `lib/api/transactions.ts`
  - Modify: `lib/format.ts`
  - Modify: `hooks/use-transaction-review.ts`
  - Modify: `components/transactions/transactions-view-hooks.ts`
  - Test: `lib/transaction-ledger.test.ts` (verifies `buildLedgerParams` omits default `sort` and forwards non-default `sort` and `type`)
  - Test: `lib/api/transactions.test.ts` (verifies `sort` serialization in list and inspector search params)
  - Test: `lib/format.test.ts` (verifies `formatSignedTransactionAmount` across all kinds and cross-currency transfers)
  - Test: `components/transactions/transactions-view-hooks.test.ts` (verifies `hasActiveTransactionFilters` includes `type` and excludes `sort`)
- **Approach:**
  1. Define and export `TRANSACTION_SORT_VALUES = ["newest", "oldest", "amount_desc", "amount_asc"] as const` and `TransactionSort` in `lib/api/transactions.ts` alongside `TransactionFilterParams`, and re-export them from `lib/transaction-ledger.ts` (avoiding a circular import between `lib/transaction-ledger.ts` and `lib/api/transactions.ts` so Fallow's `circular_dependencies` gate stays at zero). In `buildLedgerParams`, map `sort === "newest"` to `undefined` per KTD2.
  2. Add optional `sort?: TransactionSort` to `TransactionFilterParams` in `lib/api/transactions.ts` and include `["sort", "sort"]` in `STRING_FILTER_KEYS` so `appendTransactionFilterParams` (shared by `buildTransactionsSearchParams` and `buildInspectorUrl` in `lib/api/transaction-inspector.ts`) serializes it when present.
  3. Add `sort` to `useNeighborScope` in `hooks/use-transaction-review.ts` so inspector navigation inherits the active ledger sort order.
  4. Add `sort: parseAsStringLiteral(TRANSACTION_SORT_VALUES).withDefault("newest")` to `useLedgerQueryState` in `components/transactions/transactions-view-hooks.ts` and pass it into `buildLedgerParams`. Keep `hasActiveTransactionFilters` excluding `sort` (while keeping `type`) per KTD4.
  5. Add `formatSignedTransactionAmount` in `lib/format.ts` per KTD5 using a small lookup map (`expense` -> `−${amount}` with U+2212, `income` -> `+${amount}`, `transfer` -> `${amount}` preserving `A → B` cross-currency output) while keeping `formatTransactionAmount` unchanged.
- **Patterns to follow:** `TRANSACTION_SOURCE_VALUES` / `excludeAll` in `lib/transaction-ledger.ts`, `STRING_FILTER_KEYS` in `lib/api/transactions.ts`, and `formatTransactionAmount` in `lib/format.ts`.
- **Test scenarios:**
  - Happy path: `buildLedgerParams` omits `sort` (`undefined`) when `sort: "newest"`, passes `sort: "amount_desc"` when non-default, and maps `type: "income"` to `kind: "income"`.
  - Edge cases: Covers AE1. `hasActiveTransactionFilters` returns `true` when only `type` is set, and `false` when all narrowing filters are default (independent of `sort`).
  - Edge cases: Covers AE3. `formatSignedTransactionAmount` outputs `−$45.00` for expense, `+$1,500.00` for income, `$500.00` for same-currency transfer, and `Rp 500.000 → $32.00` for cross-currency transfer; `formatTransactionAmount` remains unsigned for all three.
  - Integration: `buildTransactionsSearchParams` and `appendTransactionFilterParams` omit `sort` when undefined and append `sort=amount_asc` when provided.
- **Verification:** `bun test` and `bun run typecheck` pass with zero regressions and `CC <= 4` on all new/modified helpers.

### U3. Transactions Toolbar Type & Sort Controls

- **Goal:** Render inline `Type` and `Sort` Base UI selects in the Transactions toolbar, wire them to `updateFilters` and `handleResetFilters`, and show the toolbar `Reset` button whenever any filter or non-default sort is active.
- **Requirements:** R1, R2, R3, R4
- **Dependencies:** U2
- **Files:**
  - Modify: `components/transactions/transaction-list-filters.tsx`
  - Modify: `components/transactions/transaction-list.tsx`
  - Modify: `components/transactions/transactions-view.tsx`
  - Modify: `components/transactions/transactions-view-sections.tsx`
  - Create/Test: `components/transactions/transaction-list-filters.test.tsx` (verifies closed trigger labels, type/sort callbacks, and Reset visibility using `happy-dom` + `react-dom/client`; misses full page URL history integration)
- **Approach:**
  1. Define single `TRANSACTION_TYPE_OPTIONS` (`all` -> `"All types"`, `expense` -> `"Expense"`, `income` -> `"Income"`, `transfer` -> `"Transfer"`) and `TRANSACTION_SORT_OPTIONS` (`newest` -> `"Newest first"`, `oldest` -> `"Oldest first"`, `amount_desc` -> `"Largest amount"`, `amount_asc` -> `"Smallest amount"`) arrays in `components/transactions/transaction-list-filters.tsx` and pass each array to both `<Select items={...}>` and `<SelectItem>` per KTD4.
  2. Order the inline toolbar controls as `Search`, `Type`, `Category`, `Sort`, `Filters`, `Reset`, tightening the search flex-basis (`flex-[1_1_10rem]`), `CategoryFilterSelect` width (`w-36` / `max-w-40`), and compact borderless `Type` and `Sort` triggers so all controls fit in a single desktop row at `max-w-6xl` even when `Reset` is visible; update `TransactionListDefaultToolbar` in `components/transactions/transaction-list.tsx` to use `rounded-2xl lg:rounded-4xl` with responsive vertical dividers (`hidden lg:inline-block`) when wrapping on narrower viewports.
  3. Update `TransactionListFilters` props (`values.type`, `values.sort`, `actions.onTypeChange`, `actions.onSortChange`), include `values.type` and `values.sort !== "newest"` in toolbar `Reset` visibility (keeping `CC <= 4` via a small helper), and wire `handleResetFilters` in `components/transactions/transactions-view.tsx` to reset `sort: null` alongside `type: null` and `onTypeChange`/`onSortChange` through `updateFilters` (which resets to page 1 and clears selection).
- **Patterns to follow:** `CategoryFilterSelect` in `components/transactions/transaction-list-filters.tsx`, `updateFilters` / `handleResetFilters` in `components/transactions/transactions-view.tsx`, and `happy-dom` component tests in `components/transactions/skipped-transactions-list.test.tsx`.
- **Test scenarios:**
  - Happy path: Covers AE2. Closed `Type` trigger displays `"All types"` when unset and `"Income"` (never raw `"income"`) when `type="income"`; closed `Sort` trigger displays `"Newest first"` by default and `"Largest amount"` (never raw `"amount_desc"`) when `sort="amount_desc"`.
  - Edge cases: Covers AE1. Toolbar `Reset` button is hidden when all filters are default and `sort="newest"`, visible when only `type="expense"` is active, and visible when only `sort="oldest"` is active.
  - Integration: Changing `Type` to `"all"` invokes `onTypeChange(null)`; clicking `Reset` invokes `onResetFilters`.
- **Verification:** `bun test`, `bun run typecheck`, and `bun run lint` pass with no Fallow complexity warnings.

### U4. TransactionRow Visual Distinction & Semantic Ink Tokens

- **Goal:** Define light/dark semantic `--expense` and `--income` color tokens in `app/globals.css` (distinct from `--wallet` and `--credit`) and update `TransactionRow` to replace the outline kind badge with a compact directional icon beside the title and signed, color-coded amounts.
- **Requirements:** R6, R7, R8, R9
- **Dependencies:** U2
- **Files:**
  - Modify: `app/globals.css`
  - Modify: `components/transactions/transaction-row.tsx`
  - Create/Test: `components/transactions/transaction-row.test.tsx` (verifies icon presence, absence of outline kind badge, signed amount text/classes, and accessible labels; misses visual color contrast in a real browser)
- **Approach:**
  1. Add `--expense` and `--income` custom properties to `:root` and `.dark` in `app/globals.css` and expose `--color-expense` / `--color-income` in `@theme inline` per KTD6, choosing muted red/rose ink for `--expense` and distinct green/teal ink for `--income` that maintain clear contrast on both `--card` and selected `bg-secondary` surfaces without colliding with `--wallet` (`--mint`), `--credit` (`--peach`), or `--primary`.
  2. In `components/transactions/transaction-row.tsx`, define a static `Record<TransactionKind, ...>` presentation map per KTD5 pairing each kind with its Lucide icon (`ArrowUpRightIcon` for expense, `ArrowDownLeftIcon` for income, `ArrowLeftRightIcon` for transfer), icon color/surface classes, tooltip label (`Expense` / `Income` / `Transfer`), and amount ink class (`text-expense`, `text-income`, `text-muted-foreground`).
  3. Render the compact directional icon (`shrink-0`, `aria-hidden="true"`, wrapped in `IconTooltip`) immediately beside the truncated title, remove `<Badge variant="outline">{kindLabel}</Badge>` from the badge row, render `formatSignedTransactionAmount(tx, numberFormat)` with the mapped ink class on the right, and keep `Checkbox` and `Button` `aria-label` attributes using unsigned `formatTransactionAmount(tx, numberFormat)` per R8.
- **Execution note:** After unit tests pass, perform a quick visual smoke check of `/transactions` in both light and dark modes (including a selected row and a cross-currency transfer) to confirm `--expense` and `--income` read cleanly next to wallet/credit account badges.
- **Patterns to follow:** Token definitions in `app/globals.css` (`--warning`, `--link`), `IconTooltip` usage and `*Icon` Lucide imports in `components/transactions/transaction-row.tsx`, and `docs/solutions/design-patterns/shared-light-dark-color-roles.md`.
- **Test scenarios:**
  - Happy path: Covers AE3. Expense row renders `−` signed amount with `text-expense` class and expense icon; Income row renders `+` signed amount with `text-income` class and income icon; Transfer row renders unsigned amount with `text-muted-foreground` class and transfer icon.
  - Edge cases: Cross-currency transfer renders `A → B` unsigned in `text-muted-foreground`; none of the three kinds renders the removed plain outline kind text badge in the metadata badge row.
  - Accessibility: Checkbox and inspect button `aria-label` strings still name the transaction kind (`expense`, `income`, `transfer`) and use the unsigned formatted amount; the directional icon is `aria-hidden="true"`.
- **Verification:** `bun test`, `bun run typecheck`, `bun run lint`, and light/dark visual smoke check of `/transactions` pass.

---

## Verification Contract

| Check | Command | Proves |
|---|---|---|
| Go unit, filter, inspector, and SQL explain tests | `go test ./...` | Allowlisted `sort` ordering, tiebreakers, typed 400 validation errors, neighbor keyset alignment, and `idx_transactions_page_order` preservation (U1) |
| Frontend unit & DOM tests | `bun test` | Ledger param omission on default sort, API serialization, signed amount formatting, Base UI `<Select items>` labels, toolbar Reset visibility, and `TransactionRow` rendering/accessibility (U2–U4) |
| TypeScript typecheck | `bun run typecheck` | Cross-module type alignment across `lib/`, `hooks/`, and `components/transactions/` (U2–U4) |
| Lint, format, and Fallow audit | `bun run lint` | ESLint, Prettier, and Fallow `CC <= 4` / dead-code gate pass with zero newly introduced failures (U2–U4) |
| Visual smoke check | Manual check of `/transactions` in light and dark modes | `--expense` / `--income` ink contrast on default and selected rows, separation from wallet mint / credit peach account badges, and toolbar alignment (U3–U4) |

---

## Definition of Done

- All four units (`U1`–`U4`) are implemented with their test files and pass `go test ./...`, `bun test`, `bun run typecheck`, and `bun run lint`.
- `/transactions` exposes inline `Type` and `Sort` selects with human-readable closed trigger labels, URL sync, page-1 reset on change, and accurate toolbar `Reset` vs. empty-state `Reset filters` behavior.
- `TransactionRow` displays a directional icon beside the title and signed, color-coded amounts for `Expense`, `Income`, and `Transfer` without the removed outline kind badge, while preserving accessible labels and `DESIGN.md`'s Account Tint Rule in light and dark modes.
- Transaction Inspector Previous/Next stepping matches the active ledger sort order across all four sort modes.
- No abandoned experimental code, temporary debug output, or unused helpers remain in the diff.
