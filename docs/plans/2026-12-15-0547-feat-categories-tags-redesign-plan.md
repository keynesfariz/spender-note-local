---
title: Categories & Tags Page Redesign - Plan
type: feat
date: 2026-12-15
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
origin: docs/categories-tags-redesign-design.md
---

# Categories & Tags Page Redesign - Plan

## Goal Capsule

- **Objective:** CashNote users can scan their full set of categories and tags on desktop without wasted horizontal whitespace, filter down to matching or unused items (preserving that filter across browser Back from `/transactions`), and delete multiple categories or tags in one safe, atomic operation.
- **Means:** Hybrid 3-column category card grid and natural-width wrapping tag pill flow directly on the page canvas (`R1`, `R2`), URL-synced client-side search and usage filtering (`KTD4`), always-visible checkboxes with a `TransactionList`-style toolbar-to-bulk-bar swap (`R5`, `R6`, `KTD5`), and atomic Go bulk-delete endpoints using `db.RunImmediateTx` (`KTD1`).
- **Authority:** Product behavior is governed by `## Product Contract` and `(see origin: docs/categories-tags-redesign-design.md)`; implementation mechanisms are governed by `## Planning Contract`; repo conventions (`AGENTS.md`, `DESIGN.md`, `CONCEPTS.md`, and `docs/solutions/`) constrain code shape and verification.
- **Execution Profile:** Single pull request containing five dependency-ordered implementation units (`U1`–`U5`), shipping backend endpoints and frontend UI together so no dead endpoint or broken caller ever lands on the default branch.
- **Stop Conditions:** Stop and ask the user if any `session-settled:` decision proves infeasible against the live codebase, if a schema migration is unexpectedly required, or if `bun run build` / `bun run lint` exposes a pre-existing failure outside touched files.
- **Ownership:** Executed end-to-end by `ce-work` (or an implementer) through the `## Verification Contract` and `## Definition of Done`, with manual browser verification of interactive dialog, menu, and theme states before shipping.

---

## Product Contract

### Summary

Redesign `/categories` to replace its full-width single-column list with a compact 3-column card grid for Categories and a wrapping pill flow for Tags directly on the page canvas. Add instant client-side search and an `All / Used / Unused` filter synced to URL query parameters, paired with always-visible selection checkboxes, a toolbar-to-bulk-bar swap, and atomic bulk deletion for both categories and tags.

### Problem Frame

The current `/categories` page wraps both Categories and Tags in a single full-width `<Card>` inside CashNote's 1152px desktop container (`components/categories/categories-tags-view.tsx`). Each row contains only an icon, a short name, a transaction count, and two action buttons, leaving a wide expanse of empty horizontal whitespace down the center of every row. Users also have no way to filter categories or tags by name or usage, and pruning unused entries requires deleting them one by one.

### Key Decisions

- **Hybrid layout per tab:** Use a compact 3-column card grid for Categories and a natural-width wrapping pill flow for Tags, removing the outer wrapper card on both tabs (`session-settled: user-approved — chosen over a uniform card grid for both, a multi-column row directory, a side-by-side split view, and keeping outer card wrappers: Categories need card space for icons and badges while short tag names pack tightly as pills with zero wasted space`). Governs R1, R2.
- **Always-visible checkboxes with overflow menu:** Show a checkbox on every selectable item and move single-item Edit/Rename and Delete into a compact `...` menu, omitting both on the read-only `Other` system default (`session-settled: user-directed — chosen over an explicit Select mode toggle and hover-reveal checkboxes: matches the Transactions page selection model directly without adding a separate mode`). Governs R5, R7.
- **Toolbar swaps to Bulk bar on selection:** Replace the search-and-filter controls with the Bulk bar whenever one or more items are selected, matching `TransactionList` (`session-settled: user-directed — chosen over keeping search visible beside an inline bulk bar and a sticky bottom floating bar: keeps toolbar behavior consistent with Transactions and requires clearing selection before editing filters`). Governs R6.
- **Dedicated click targets on items:** Only the transaction-count link navigates to `/transactions`, checkboxes toggle selection, and `...` opens Edit/Delete; clicking the item name or card/pill background does nothing (`session-settled: user-directed — chosen over linking the whole name+count or toggling selection on card click: avoids nested interactive elements and accidental selections`). Governs R7.
- **Preserved selection and explicit dialog summary:** Keep selection reconciled against live data across unexpected list changes, show any hidden count in the Bulk bar, and list exact selected item names plus impact summary in the bulk-delete dialog (`session-settled: user-approved — chosen over dropping hidden selections and rendering a pinned selected-chips strip: protects against silent deletion surprises without extra layout chrome`). Governs R6, R8, R9.
- **Instant search plus usage filter in canonical order:** Pair instant case-insensitive name search with an `All / Used / Unused` usage filter while preserving canonical backend sort order (`session-settled: user-approved — chosen over search-only and adding a sort selector: enables two-click pruning of unused items without overriding category sort order`). Governs R3, R4.

### Requirements

**Layout & Visual Density**
- R1. Remove the outer wrapper `<Card>` on both `/categories` tabs so the toolbar and items sit directly on the `PageLayout` canvas, matching `/accounts` and CashNote's flat hairline-ringed Warm Bankbook surface tokens (`DESIGN.md`).
- R2. Render Categories as a responsive compact 3-column card grid (`1` column on mobile, `2` on `sm`, `3` on `lg`) and Tags as a natural-width wrapping pill flow (`flex flex-wrap gap-2`), preserving existing header `New category` / `New tag` actions and tab total count badges.

**Search, Filtering & URL State**
- R3. Provide an instant case-insensitive substring search over item names (trimming leading/trailing whitespace when matching and detecting active filters) alongside an `All / Used / Unused` usage filter (`Used` = `transaction_count > 0`, `Unused` = `transaction_count === 0`), filtering `Other` normally and preserving canonical backend sort order (`is_system ASC, sort_order ASC, LOWER(name) ASC` for categories; `LOWER(name) ASC, created_at_utc ASC` for tags).
- R4. Sync `?q=` and `?usage=` to the URL via `nuqs` alongside `?tab=categories|tags` so browser Back from `/transactions` restores the active filter, and atomically reset `?q=""`, `?usage="all"`, and selection when switching to the other tab (clicking the already-active tab is a no-op).

**Selection, Toolbar Swap & Item Interactions**
- R5. Render an always-visible checkbox on every selectable Category card and Tag pill with Shift+Click range selection scoped to currently visible selectable items, and omit both the checkbox and `...` menu on the read-only `Other` (`is_system === 1`) system default card while showing its `System default` badge and excluding it from `Select all visible`.
- R6. Swap the toolbar's controls between the default state (`Select all visible` checkbox + search input + `All / Used / Unused` control) when `0` items are selected and the Bulk bar (`Select all visible` checkbox + `N selected` or `N selected (M hidden)` + `Clear` + soft-destructive `Delete`) when `1+` items are selected, while keeping the active filter applied to the visible grid/pills and deriving all counts from live query data so deleted items never linger as ghosts.
- R7. Keep click targets strictly separate on every Category card and Tag pill: the checkbox toggles selection without intercepting adjacent clicks, the transaction-count link navigates to `/transactions?category=<name>&range=all` or `/transactions?tag=<name>&range=all`, the `...` menu opens single-item Edit/Rename or Delete, and clicking the name or card/pill background does nothing.

**Atomic Bulk Delete & Single-Item Compatibility**
- R8. Bulk-deleting categories requires confirming in a dialog that lists the exact selected category names (scrollable when long), states the exact total affected transaction count across selected categories, always displays a `Replacement category` `<Select>` defaulting to `Other` and excluding every category in the selected batch, and executes all reassignments (`transactions.category_id`, `transactions.updated_at_utc`, and `email_extractions.category`) and deletions inside a single atomic database transaction.
- R9. Bulk-deleting tags confirms in a dialog that lists the exact selected tag names (scrollable when long), states accurate tag-assignment impact without double-counting shared transactions (exact transaction count for 1 tag, tag-assignment phrasing for 2+ tags, omitted when total is 0), and deletes all selected tags inside a single atomic database transaction while leaving transactions intact.
- R10. Preserve existing single-item Edit/Rename (`CategoryEditor`, `TagEditor`) and single-item Delete (`DeleteCategoryDialog`, `DeleteTagDialog`) flows via each item's `...` menu, pruning a single-deleted item from `selectedIds` if it was checked and blocking dialog dismissal while any delete request is pending.

### Acceptance Examples

- AE1. **Toolbar swap preserves active filter and keyboard focus**
  - **Covers:** R5, R6
  - **Given:** The user is on Categories filtered to `?usage=unused` showing 4 unused custom categories.
  - **When:** The user checks `Select all visible` via keyboard Space.
  - **Then:** All 4 visible categories become checked, the toolbar swaps to the Bulk bar showing `4 selected` with `Clear` and `Delete`, the grid remains filtered to the 4 unused categories, and keyboard focus stays on `Select all visible`.
- AE2. **System default `Other` is excluded from selection and `Select all visible`**
  - **Covers:** R3, R5
  - **Given:** The user searches `?q=other` on Categories so only the `Other` (`is_system === 1`) card is visible.
  - **When:** The toolbar and grid render.
  - **Then:** The `Other` card displays its `System default` badge with no checkbox and no `...` menu, and `Select all visible` is disabled and unchecked.
- AE3. **Atomic bulk category delete reassigns transactions and email extractions**
  - **Covers:** R8
  - **Given:** Categories `Coffee` (2 transactions, 1 email extraction) and `Snacks` (1 transaction, 1 email extraction) are selected, and the user chooses `Food` as the replacement category.
  - **When:** The user confirms bulk deletion.
  - **Then:** `POST /api/categories/delete` returns `{ deletedCount: 2 }`, all 3 transactions now reference `Food`'s ID with updated `updated_at_utc`, both email extractions now carry category `Food`, both deleted categories are gone, selection clears, and `categories`, `transactions`, and `spending` queries invalidate.
- AE4. **Multi-tag bulk delete reports truthful assignment impact**
  - **Covers:** R9
  - **Given:** Two tags `Work` (`transaction_count: 3`) and `Trip` (`transaction_count: 2`) are selected (sharing transactions in `transaction_tags`).
  - **When:** The Bulk Delete Tags dialog opens.
  - **Then:** The dialog lists both tag names and reports `5 tag assignments` across transactions (reassuring transactions remain intact) instead of claiming `5 distinct transactions`.
- AE5. **Stale batch or deleted replacement fails atomically and refreshes recovery state**
  - **Covers:** R8, R9
  - **Given:** The Bulk Delete Categories dialog is open with `[Coffee, Snacks]` and replacement `Food`, and another tab deletes `Food` before Confirm is clicked.
  - **When:** The user clicks Confirm.
  - **Then:** `POST /api/categories/delete` returns `400` without deleting `Coffee` or `Snacks`, the dialog displays an inline destructive alert, invalidates `["categories"]`, drops the missing `Food` option (falling back to `Other`), and stays open so the user can retry cleanly.
- AE6. **Browser Back restores URL filters; switching tabs clears them**
  - **Covers:** R4, R7
  - **Given:** The user filters Tags with `?tab=tags&q=trip&usage=used` and clicks a tag's transaction-count link to open `/transactions?tag=Trip&range=all`.
  - **When:** The user navigates Back, then switches to the Categories tab.
  - **Then:** Navigating Back restores `?tab=tags&q=trip&usage=used`; switching to Categories updates the URL to `/categories` (default params omitted) and clears selection.

### Scope Boundaries

- **In scope:** `/categories` page layout redesign, client-side search and usage filtering synced to URL via `nuqs`, always-visible selection checkboxes with Shift+Click range select, toolbar-to-bulk-bar swap, shared `Checkbox` indeterminate styling fix, single-item overflow menu (`...`) with proper focus restoration, bulk-delete confirmation dialogs, and atomic Go `POST /api/categories/delete` and `POST /api/tags/delete` endpoints with unit/route tests.
- **Out of scope:** Drag-and-drop category reordering (`sort_order` editing), custom client-side sort selectors, bulk rename or bulk icon editing, tag colors or icons, and changes to how categories or tags render on Dashboard, Transactions, Import, or Assistant pages.
- **Considered and not built:**
  - **Backend distinct-transaction-count endpoint for multi-tag bulk delete:** Omitted because `transaction_tags` is many-to-many and truthful `"tag assignments"` copy avoids adding a dedicated preview endpoint solely for confirmation prose; revisit only if users specifically ask for exact distinct transaction counts before deleting multiple tags.
  - **Zustand store for `/categories` selection/dialog UI:** Omitted per `docs/solutions/design-patterns/zustand-client-ui-store-pitfalls.md` because selection, dialog state, and trigger refs are single-page ephemeral state where local React state handles unmount and Strict Mode cleanly; revisit only if selection must persist across routes.
  - **Migrating existing single-item `DELETE /api/categories/:id` and `DELETE /api/tags/:id` onto the bulk endpoints:** Omitted to keep existing single-item contracts and tests untouched; revisit only during a dedicated API consolidation sweep.

#### Deferred to Follow-Up Work

- Automated DOM/browser E2E test harness for Base UI dialogs and keyboard focus cycles (the repository currently runs `node:test` pure-logic tests only; manual browser verification covers interactive UI states in this PR).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Mirror `POST /api/transactions/delete` with `db.RunImmediateTx` for atomic bulk deletes** (`session-settled: user-approved — chosen over hardcoded Other fallback, per-item replacement pickers, and sequential single-item DELETE requests: one atomic transaction prevents partial deletes and matches CashNote's existing bulk-delete route convention`). Add `POST /api/categories/delete` (`{ categoryIds, replaceWithCategory? }` -> `{ deletedCount }`) and `POST /api/tags/delete` (`{ tagIds }` -> `{ deletedCount }`) as Next.js `goRoutes` handlers backed by `domain.DeleteCategories` and `domain.DeleteTags` using `db.RunImmediateTx`, `normalizeIDs`, and typed `&ValidationError{}` / `&NotFoundError{}`. Governs R8, R9.
- KTD2. **Extract pure filtering, selection, and replacement logic into `lib/taxonomy-list.ts`** to satisfy Fallow's `CC <= 4` (`maxCrap = 30` without measured coverage), `maxFileLines: 500`, and `lib -> lib` zone boundary while enabling full `bun test` (`node:test`) coverage without a DOM runner. Do not reuse `selectAllIds` from `lib/transaction-ledger.ts` directly because it overwrites hidden selections; instead build union/difference visible-selection helpers while reusing `resolveRangeSelectionIds` from `lib/transaction-list.ts`.
- KTD3. **Keep one persistent toolbar shell across the Default Toolbar <-> Bulk Bar swap** so the `Select all visible` `<Checkbox>` stays mounted across `0 <-> 1+` transitions instead of unmounting and dropping keyboard focus to `document.body` (improving on `TransactionList`'s conditional component swap). Explicitly move focus to `Select all visible` when `Clear` is activated—falling back to the newly restored search `<Input>` when `Select all visible` is disabled (`visibleSelectableCount === 0`)—compute `someVisibleSelected` strictly from `visibleSelectedCount` (not total `selectedItems.length`), and add `data-indeterminate:` styling + `<MinusIcon />` to `components/ui/checkbox.tsx`. Governs R5, R6.
- KTD4. **Sync `?tab`, `?q`, and `?usage` via a single `nuqs` `useQueryStates` hook with direct controlled `<Input>`** (`session-settled: user-approved — chosen over local-only component state: restores filtered views on browser Back from `/transactions` using the `nuqs` library already mounted on `/categories`). Bind search `<Input>` directly instead of `DebouncedSearchInput` (client-side filtering over already-loaded queries is instantaneous and avoids 250ms lag or whitespace-clearing quirks), and reset `{ tab: nextTab, q: "", usage: "all" }` atomically on tab switch. Governs R3, R4.
- KTD5. **Use a compact 3-button pill toggle (`All` / `Used` / `Unused`) for the usage filter and Base UI `<Select items={...}>` for replacement category** so usage switching is one click inside the pill toolbar while the category replacement dropdown passes a shared `{ value, label }[]` `items` array (preventing Base UI's raw-value closed-label bug from `docs/solutions/ui-bugs/base-ui-select-items-label-resolution.md`) and drops the phantom-option fallback so vanished replacements cleanly revert to `Other`. Governs R3, R8.
- KTD6. **Isolate per-item checkbox hit areas (`after:inset-0`) and capture `DropdownMenu` trigger refs for focus restoration.** Override `components/ui/checkbox.tsx`'s default `after:-inset-x-3 after:-inset-y-2` hit-area expansion on card and tag-pill checkboxes so nearby count links and `...` triggers are never intercepted (`R7`). Hold `moreButtonRef` on each item's `...` `<Button>` (mirroring `AccountCardActions` in `components/accounts/account-card.tsx`), make `EditorFocus.trigger` nullable, and wire `finalFocus` + `isPending` dismissal guards on all single and bulk delete dialogs (`R10`).
- KTD7. **Host-keyed bulk-delete dialogs with live query reconciliation and `onError` invalidation.** Extend `TaxonomyOperation` in `categories-tags-view.tsx` with `bulk-delete-categories` and `bulk-delete-tags` keyed on the whole dialog component (never on `DialogContent`, avoiding `docs/solutions/ui-bugs/base-ui-dialog-content-key-remount-sticks-open.md`), snapshot `selectedIds` onto the bulk-delete operation payload at open time, reconcile those IDs against live query data inside the dialog (calling `setOpen(false)` explicitly if live selection drops to `0` rather than masking `open && selectedItems.length > 0`, which avoids `docs/solutions/ui-bugs/popover-open-state-reopens-after-disabled-toggle.md`), and invalidate `[key]` on mutation error so `400`/`404` races refresh immediately. Governs R8, R9, R10.
- KTD8. **Use inline TypeScript types in `lib/api/categories.ts` and `lib/api/tags.ts`** matching `deleteTransactionsApi` in `lib/api/transactions.ts` (`{ deletedCount: number }`), avoiding unnecessary changes to `cmd/gen-ts-types/main.go` and `lib/api/types.generated.ts`.

### High-Level Technical Design

#### Selection & Toolbar Swap State Flow

```mermaid
flowchart TB
  Start["Mounted /categories tab\nURL: ?tab & ?q & ?usage"] --> Load{Query State}
  Load -->|isLoading| Skel["Toolbar (Select-all disabled)\n+ Grid/Pill Skeletons"]
  Load -->|isError| Err["Canvas Error Alert\n(Toolbar hidden)"]
  Load -->|items.length == 0| Empty["Standalone Empty Card\n(Toolbar hidden)"]
  Load -->|items.length > 0| Filter["Pure filterTaxonomyItems(items, q, usage)\n+ resolveSelectedItems(items, selectedIds)"]

  Filter --> Toolbar["Persistent Toolbar Shell\n(Select all visible Checkbox stays mounted)"]
  Toolbar -->|selectedItems == 0| DefaultSlot["Default Slot:\nSearch Input + All / Used / Unused"]
  Toolbar -->|selectedItems >= 1| BulkSlot["Bulk Bar Slot:\nN selected (M hidden) + Clear + Delete"]

  DefaultSlot -->|"Check item / Shift+Click / Select all visible"| BulkSlot
  BulkSlot -->|"Uncheck last OR Clear (focus -> Select all / Search)"| DefaultSlot
  BulkSlot -->|"Click Delete"| Dialog["Host-Keyed Bulk Delete Dialog\n(Live selectedItems + Replacement Select for Categories)"]

  Filter -->|visibleItems == 0| FiltEmpty["Filtered Empty Card\n(Clear filters preserves selectedIds)"]
  Filter -->|visibleItems > 0| Canvas["Categories: 3-col Card Grid\nTags: Wrapping Pill Flow"]
```

#### Atomic Bulk-Delete Write Path

```mermaid
flowchart TB
  UI["BulkDeleteCategoriesDialog / BulkDeleteTagsDialog"] -->|"POST /api/categories/delete\nor /api/tags/delete"| Route["Go goRoutes Handler\nhttpx.WithDB + httpx.DecodeJSON"]
  Route --> Domain["domain.DeleteCategories / domain.DeleteTags"]
  Domain --> Norm["normalizeIDs(rawIDs)\nEmpty -> 400 ValidationError"]
  Norm --> Tx["db.RunImmediateTx (BEGIN IMMEDIATE)"]
  Tx --> CatCheck{"Categories path?"}
  CatCheck -->|Yes| CatSteps["1. Load WHERE id IN ? (count mismatch -> 404)\n2. Reject any is_system == 1 -> 400\n3. Resolve replaceWithCategory (blank -> Other; missing or in batch -> 400)\n4. Update transactions.category_id & updated_at_utc\n5. Update email_extractions.category IN targetNames\n6. Delete categories WHERE id IN ?"]
  CatCheck -->|No - Tags| TagSteps["1. Delete tags WHERE id IN ?\n   (ON DELETE CASCADE clears transaction_tags)\n2. RowsAffected != len(ids) -> 404 rollback"]
  CatSteps --> Resp["200 { deletedCount }"]
  TagSteps --> Resp
  Resp -->|"onSuccess"| Inval["Invalidate [key], [transactions], [spending]\nClear selectedIds + range anchor + close"]
  Route -->|"400 / 404 Error"| ErrRec["Inline Alert + invalidate [key]\nReconcile live items & replacement options"]
```

### Cross-File Contracts (Directional Guidance)

Directional interface contracts to keep units `U1`–`U5` aligned across files without type drift (not copy-paste implementation code):

- **HTTP JSON contracts (`U1` <-> `U2`):**
  - `POST /api/categories/delete` — request `{ categoryIds: string[]; replaceWithCategory?: string }`, response `200 { deletedCount: number }`, errors `400` (`ValidationError`) or `404` (`NotFoundError`).
  - `POST /api/tags/delete` — request `{ tagIds: string[] }`, response `200 { deletedCount: number }`, errors `400` (`ValidationError`) or `404` (`NotFoundError`).
- **Pure helpers (`lib/taxonomy-list.ts`, `U2` -> `U3`/`U4`/`U5`):**
  - Shared types: `TaxonomyUsageFilter = "all" | "used" | "unused"`, `TaxonomyItemBase = { id: string; name: string; transaction_count: number }`, `SelectOption = { value: string; label: string }`.
  - Exports: `filterTaxonomyItems<T extends TaxonomyItemBase>(items: readonly T[], query: string, usage: TaxonomyUsageFilter): T[]`; `hasActiveTaxonomyFilters(query: string, usage: TaxonomyUsageFilter): boolean`; `resolveSelectedItems<T extends { id: string }>(allItems: readonly T[], selectedIds: readonly string[]): T[]`; `computeVisibleSelectionState(selectedItems: readonly { id: string }[], visibleSelectableIds: readonly string[]): { visibleSelectedCount: number; hiddenSelectedCount: number; allVisibleSelected: boolean; someVisibleSelected: boolean }`; `toggleSelectedIds(selectedIds: readonly string[], targetIds: readonly string[], checked: boolean): string[]`; `toggleSelectAllVisibleIds(selectedIds: readonly string[], visibleSelectableIds: readonly string[], checked: boolean): string[]`; `pruneSelectedIds(selectedIds: readonly string[], removedId: string): string[]`; `buildBulkCategoryReplacementOptions(categories: readonly Pick<CategorySummary, "id" | "name">[], selectedIds: readonly string[]): SelectOption[]`; `resolveBulkReplacementValue(current: string, options: readonly SelectOption[]): string`.
- **Component boundaries (`U3`/`U4` <-> `U5`):**
  - `TaxonomyToolbar`: `{ search: string; onSearchChange: (value: string) => void; searchLabel: string; searchPlaceholder: string; usage: TaxonomyUsageFilter; onUsageChange: (value: TaxonomyUsageFilter) => void; isLoading: boolean; visibleSelectableCount: number; selectedCount: number; hiddenSelectedCount: number; allVisibleSelected: boolean; someVisibleSelected: boolean; onToggleSelectAllVisible: (checked: boolean) => void; onClearSelection: () => void; onDeleteSelected: () => void; bulkDeleteButtonRef: RefObject<HTMLButtonElement | null> }`.
  - `CategoryGrid`: `{ items: CategorySummary[]; selectedSet: ReadonlySet<string>; onToggleItem: (id: string, checked: boolean, shiftKey: boolean) => void; onEdit: (item: CategorySummary, trigger: HTMLButtonElement | null) => void; onDelete: (item: CategorySummary, trigger: HTMLButtonElement | null) => void }`.
  - `TagPillFlow`: `{ items: TagSummary[]; selectedSet: ReadonlySet<string>; onToggleItem: (id: string, checked: boolean, shiftKey: boolean) => void; onEdit: (item: TagSummary, trigger: HTMLButtonElement | null) => void; onDelete: (item: TagSummary, trigger: HTMLButtonElement | null) => void }`.
  - `BulkDeleteCategoriesDialog` / `BulkDeleteTagsDialog`: `{ selectedIds: readonly string[]; categories` (or `tags`) `: CategorySummary[] | TagSummary[]; trigger: HTMLButtonElement | null; fallback: RefObject<HTMLButtonElement | null>; onCompleted: () => void }`.

### Implementation Constraints & Research Grounding

- **Hard "Do NOT" guardrails:**
  - Do **not** add `fallow-ignore`, `eslint-disable`, or `@ts-ignore` to silence checks—extract small helpers or subcomponents until every TS/React function is `CC <= 4` and every file is `< 500` lines.
  - Do **not** run `go test ./...` or `go vet ./...` at the repo root (bracketed `[id]` route directories fail Go import-path checks).
  - Do **not** put a changing `key` on `DialogContent` / `AlertDialogContent`, mask controlled `open` with `open && selectedItems.length > 0`, omit `items={...}` on Base UI `<Select>`, use `<Button render={<Link ... />} />`, import `FormEvent` from `"react"`, use `DebouncedSearchInput`, or introduce a Zustand store.
- **Fallow complexity & file size gates:** `.fallowrc.json` enforces `maxFileLines: 500`, zone boundaries (`lib -> lib`, `hooks -> hooks/stores/lib`, `components -> components/hooks/stores/lib`), and default `maxCrap: 30` (with 0% measured coverage, any new or modified TS/React function at `CC >= 5` fails `bun run lint` / `bunx fallow audit`). Keep every new or modified function at `CC <= 4` via small helpers and subcomponents (`docs/solutions/workflow-issues/fallow-estimated-crap-flags-cc5-without-coverage.md`).
- **Base UI dialog key pitfall:** Never place a changing React `key` on `DialogContent` / `AlertDialogContent`; always key the dialog component in its host (`TaxonomyOperationDialog`) with a retained monotonic key (`docs/solutions/ui-bugs/base-ui-dialog-content-key-remount-sticks-open.md`).
- **Base UI `<Select>` & `<Link>` rules:** Pass `items={options}` on every `<Select>` (`docs/solutions/ui-bugs/base-ui-select-items-label-resolution.md`); never use `<Button render={<Link ... />} />` (`docs/solutions/ui-bugs/base-ui-button-render-link-semantics.md`).
- **Next.js `goRoutes` Go toolchain constraint:** Never run `go test ./...` or multi-dir `go vet` from the repo root because bracketed `[id]`/`[emailId]` route directories fail Go import-path checks (`docs/solutions/workflow-issues/nextjs-goroutes-bracket-dirs-break-go-test-and-vet.md`). Run targeted `go test` packages, per-file `go vet`, and `bun run build`.
- **ESLint & Tailwind conventions:** Do not import `FormEvent` from `"react"` (use `SubmitEvent<HTMLFormElement>`); do not use native `<select>`; satisfy `better-tailwindcss/enforce-canonical-classes`; follow Warm Bankbook semantic tokens (`DESIGN.md`, `docs/solutions/design-patterns/shared-light-dark-color-roles.md`) and never repurpose `Sage Cash` or `Apricot Credit` outside accounts.
- **No `input-group.tsx`:** `components/ui/input-group.tsx` is not installed; style the search box with a plain wrapper around `components/ui/input.tsx` inside `.transaction-list-toolbar` (mirroring `components/transactions/transaction-list-filters.tsx`).

### Risks & Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Compact tag pill checkbox hit-area overlap | Clicking a tag's transaction count or `...` menu toggles the checkbox instead | Override `Checkbox` pseudo-element with `after:inset-0` on cards/pills and verify spacing in browser |
| `DropdownMenu` focus drop after Edit/Delete | Closing a dialog opened from `...` drops focus to `document.body` | Capture `moreButtonRef` on the `...` trigger button (never `DropdownMenuItem`) and wire `finalFocus` on all edit/delete dialogs |
| Stale selection or deleted replacement race (`400`/`404`) | Bulk delete fails or leaves phantom deleted replacement selected | Derive `selectedItems` from live query data, prune single-deleted IDs, remove phantom fallback option, and invalidate `[key]` on `onError` |
| Toolbar height jump or focus loss on `0 <-> 1+` swap | Vertical layout shift and keyboard focus drop on `Select all visible` | Keep one persistent `.transaction-list-toolbar` container with consistent height (`min-h-11`) and always-mounted `Select all visible` checkbox |
| Fallow `CC >= 5` or dead-code failure | `bun run lint` / `bunx fallow audit` fails pre-commit gate | Extract pure logic into `lib/taxonomy-list.ts`, split bulk dialogs into `bulk-delete-dialogs.tsx`, keep functions `CC <= 4`, and delete replaced `category-rows.tsx` / `tag-rows.tsx` |

---

## Implementation Units

### U1. Atomic Go bulk-delete domain functions and HTTP routes

- **Goal:** Implement atomic bulk deletion for Categories (with shared replacement reassignment across `transactions` and `email_extractions`) and Tags in Go, exposed via Next.js `goRoutes`.
- **Requirements:** R8, R9
- **Dependencies:** None
- **Files:**
  - Modify `internal/domain/categories.go`
  - Modify `internal/domain/tags.go`
  - Modify `internal/domain/categories_tags_test.go`
  - Create `app/api/categories/delete/route.go`
  - Create `app/api/categories/delete/route_test.go`
  - Create `app/api/tags/delete/route.go`
  - Create `app/api/tags/delete/route_test.go`
  - *Test seam:* Domain tests in `internal/domain/categories_tags_test.go` prove SQLite FK/reassignment/rollback invariants directly against a real DB; route tests in `app/api/{categories,tags}/delete/route_test.go` prove JSON decoding, HTTP status mapping (`200`/`400`/`404`), and response shapes; neither tests browser UI wiring.
- **Approach:**
  1. Implement `DeleteCategories(gdb *gorm.DB, rawIDs []string, replaceWithCategory string) (int64, error)` in `internal/domain/categories.go` following `KTD1`: normalize/dedupe IDs via `normalizeIDs` (empty -> `&ValidationError{}`), run inside `db.RunImmediateTx`, load targeted categories (`len(targets) != len(ids)` -> `&NotFoundError{}`), reject any `IsSystem == 1` (`&ValidationError{}`), resolve `replaceWithCategory` defaulting blank to `DefaultCategory` (`"Other"`), reject missing replacement or replacement inside the selected ID set (`&ValidationError{}`), update `transactions` (`category_id`, `updated_at_utc`) and `email_extractions` (`category IN targetNames` -> `replacement.Name`), and delete targeted categories checking `RowsAffected`.
  2. Implement `DeleteTags(gdb *gorm.DB, rawIDs []string) (int64, error)` in `internal/domain/tags.go` following `KTD1`: normalize/dedupe IDs via `normalizeIDs`, run inside `db.RunImmediateTx`, delete `WHERE id IN ?` from `db.Tag{}` (relying on `ON DELETE CASCADE` for `transaction_tags` with `PRAGMA foreign_keys = ON`), and return `&NotFoundError{}` (rolling back the transaction) if `int(res.RowsAffected) != len(ids)`.
  3. Create thin `POST` route handlers in `app/api/categories/delete/route.go` and `app/api/tags/delete/route.go` mirroring `app/api/transactions/delete/route.go`.
- **Patterns to follow:** `app/api/transactions/delete/route.go`, `app/api/transactions/bulk/route_test.go` (`TestMain` temp `DATABASE_PATH`), `DeleteTransactions` and `normalizeIDs` in `internal/domain/transactions_mutations.go`, `db.RunImmediateTx` in `internal/db/tx.go`.
- **Test scenarios:**
  - Covers AE3. `DeleteCategories` with 2 custom categories linked to transactions and `email_extractions` and an explicit surviving replacement category deletes both categories, returns `deletedCount: 2`, reassigns all transactions (updating `updated_at_utc`) and `email_extractions.category` to the replacement, and leaves other categories untouched.
  - `DeleteCategories` with blank or whitespace `replaceWithCategory` defaults replacement to `Other`.
  - `DeleteCategories` with duplicate IDs in payload deduplicates via `normalizeIDs` and returns unique `deletedCount` without `404`.
  - `DeleteCategories` with empty or blank-only `categoryIds` returns `ValidationError` (`400`) with zero DB mutations.
  - `DeleteCategories` when one ID is missing returns `NotFoundError` (`404`) and rolls back so existing IDs in the batch remain untouched.
  - `DeleteCategories` when the batch includes `Other` (`is_system = 1`) returns `ValidationError` (`400`) and deletes nothing.
  - Covers AE5. `DeleteCategories` when `replaceWithCategory` does not exist or is one of the selected categories returns `ValidationError` (`400`) and deletes nothing.
  - `DeleteTags` with 2 tags attached to shared and separate transactions returns `deletedCount: 2`, deletes `transaction_tags` rows via cascade, and leaves all transactions intact.
  - `DeleteTags` with duplicate IDs deduplicates and returns unique `deletedCount`; empty/blank IDs return `ValidationError` (`400`); any missing ID returns `NotFoundError` (`404`) and rolls back the entire batch.
  - Route tests for both `POST /api/categories/delete` and `POST /api/tags/delete` verify `200` `{ "deletedCount": N }`, invalid JSON -> `400`, validation failure -> `400`, and missing ID -> `404`.
- **Verification:** All new Go domain and HTTP route tests pass cleanly via targeted `go test`, per-file `go vet` passes on every `app/api/**/route.go`, and no existing category/tag CRUD tests regress.

### U2. Client bulk-delete APIs and pure taxonomy filtering/selection helpers

- **Goal:** Add frontend bulk-delete API callers and pure, unit-tested filtering, selection-reconciliation, select-all, and replacement-option helpers in `lib/`.
- **Requirements:** R3, R4, R5, R6, R8, R9
- **Dependencies:** U1
- **Files:**
  - Modify `lib/api/categories.ts`
  - Modify `lib/api/tags.ts`
  - Create `lib/taxonomy-list.ts`
  - Create `lib/taxonomy-list.test.ts`
  - *Test seam:* `lib/taxonomy-list.test.ts` (`node:test` via `bun test`) exhaustively proves every filter, selection, hidden-count, range-select, and replacement-option invariant in isolation; it does not cover React rendering or Base UI focus behavior.
- **Approach:**
  1. Add `deleteCategoriesApi({ categoryIds, replaceWithCategory })` in `lib/api/categories.ts` and `deleteTagsApi(tagIds)` in `lib/api/tags.ts` following `KTD8`.
  2. Implement focused, `CC <= 4` pure functions in `lib/taxonomy-list.ts` (`KTD2`):
     - `filterTaxonomyItems(items, query, usage)` using trimmed case-insensitive name matching and `all | used | unused` filtering, keeping input order intact and filtering `Other` normally (`R3`).
     - `hasActiveTaxonomyFilters(query, usage)` treating whitespace-only `query` as inactive.
     - `resolveSelectedItems(allItems, selectedIds)` reconciling selected IDs against live full-list query data so externally deleted or single-deleted items drop cleanly (`R6`).
     - `computeVisibleSelectionState(selectedItems, visibleSelectableIds)` returning `visibleSelectedCount`, `hiddenSelectedCount`, `allVisibleSelected`, and `someVisibleSelected` (strictly from `visibleSelectedCount`, `false` when `visibleSelectableIds.length === 0`).
     - `toggleSelectedIds(selectedIds, targetIds, checked)` and `toggleSelectAllVisibleIds(selectedIds, visibleSelectableIds, checked)` that union or subtract only `visibleSelectableIds` without wiping hidden selections.
     - `buildBulkCategoryReplacementOptions(categories, selectedIds)` excluding every selected category ID, guaranteeing `DEFAULT_CATEGORY` (`"Other"`) is present, and omitting phantom deleted replacement fallbacks (`KTD5`).
     - `resolveBulkReplacementValue(current, options)` falling back to `DEFAULT_CATEGORY` whenever `current` is absent from `options`.
- **Patterns to follow:** `deleteTransactionsApi` in `lib/api/transactions.ts`, `lib/transaction-list.ts` (`resolveRangeSelectionIds`), `lib/transaction-list.test.ts`.
- **Test scenarios:**
  - `filterTaxonomyItems` filters case-insensitively with trimmed whitespace, treats whitespace-only query as matching all, filters `used` (`> 0`) and `unused` (`=== 0`), filters `Other` normally, and preserves canonical order.
  - `hasActiveTaxonomyFilters` returns `false` for `("   ", "all")` and `true` when trimmed query is non-empty or usage is `"used"` / `"unused"`.
  - Covers AE2. `computeVisibleSelectionState` returns `allVisibleSelected: false`, `someVisibleSelected: false` when `visibleSelectableIds` is empty (both filtered-empty and `Other`-only views), and returns `someVisibleSelected: false` when `hiddenSelectedCount > 0` and `visibleSelectedCount === 0`.
  - `toggleSelectAllVisibleIds` checking all unions `visibleSelectableIds` while keeping hidden selections; unchecking all removes only `visibleSelectableIds` while retaining hidden selections.
  - `resolveSelectedItems` drops stale IDs no longer present in live query data and reflects updated names/counts from live data.
  - `buildBulkCategoryReplacementOptions` excludes all selected category IDs, keeps surviving categories plus `Other` even when all custom categories are selected, and `resolveBulkReplacementValue` falls back to `Other` when a previously selected replacement disappears.
- **Verification:** `bun test` passes all `lib/taxonomy-list.test.ts` assertions, `bun run typecheck` and `eslint` pass on touched files, and every helper in `lib/taxonomy-list.ts` stays at `CC <= 4` (full Fallow dead-code audit runs once `U5` wires all exports).

### U3. Shared Checkbox indeterminate state and persistent taxonomy toolbar / bulk bar

- **Goal:** Add proper indeterminate styling/indicator to `components/ui/checkbox.tsx` and build `TaxonomyToolbar` with a persistent `Select all visible` checkbox that swaps cleanly between search/usage filters and the Bulk bar.
- **Requirements:** R3, R5, R6
- **Dependencies:** U2
- **Files:**
  - Modify `components/ui/checkbox.tsx`
  - Create `components/categories/taxonomy-toolbar.tsx`
  - *Test seam:* Logic is already unit-tested in `U2`; this unit is pure UI composition verified via typecheck, lint/Fallow, build, and manual browser keyboard/visual testing (no DOM runner in repo).
- **Approach:**
  1. Update `components/ui/checkbox.tsx` (`KTD3`) to add `data-indeterminate:` primary border/background/foreground styles matching `data-checked:` and render `<MinusIcon />` inside `CheckboxPrimitive.Indicator` when `props.indeterminate` is true (keeping `CC <= 2`).
  2. Create `components/categories/taxonomy-toolbar.tsx` (`KTD3`, `KTD5`) rendering one persistent `.transaction-list-toolbar` pill container (`min-h-11`) with:
     - Left anchor: always-mounted `Select all visible` `<Checkbox>` wrapped in `<IconTooltip>` (accepting a forwarded/prop `selectAllRef`), disabled when `isLoading || visibleSelectableCount === 0`, wired to `allVisibleSelected` and `someVisibleSelected`.
     - Default right slot (`selectedCount === 0`): inline search `<Input type="search">` (wired to `searchInputRef`) inside a `min-w-0 flex-[1_1_11rem]` wrapper with explicit `aria-label` and tab-specific placeholder (`Search categories…` / `Search tags…`) blending into the pill bar (matching `TransactionListDefaultToolbar`), a `hidden sm:block` divider, and a compact 3-button `All / Used / Unused` segmented pill group (`role="group"`, `aria-label="Filter by usage"`, with `aria-pressed` on each button).
     - Bulk right slot (`selectedCount > 0`): `role="status"` count label (`N selected` or `N selected (M hidden)` when `hiddenSelectedCount > 0`), `Clear` ghost button (which clears selection and focuses `selectAllRef.current` when `visibleSelectableCount > 0`, falling back to `searchInputRef.current` after the default slot renders when `Select all visible` is disabled), and soft-destructive `Delete` button (accepting `bulkDeleteButtonRef` for dialog `finalFocus`).
  3. Decompose default slot, usage filter group, and bulk slot into small subcomponents so every function stays at `CC <= 4`.
- **Patterns to follow:** `components/transactions/transaction-list.tsx` (`TransactionListDefaultToolbar`), `components/transactions/transaction-list-bulk-bar.tsx`, `.transaction-list-toolbar` in `app/globals.css`, `DESIGN.md` pill geometry.
- **Test scenarios:**
  - Test expectation: none — UI rendering and focus transitions in this unit have no DOM test harness in this repository; pure selection/filter state powering it is covered in `U2`, and interactive keyboard/visual checks (including AE1 and indeterminate minus state) run in the `## Verification Contract` manual browser pass.
- **Verification:** `bun run typecheck` and `eslint` pass with every component at `CC <= 4` (full Fallow dead-code audit, `bun run build`, and browser verification run once `U5` mounts the toolbar in `categories-tags-view.tsx`).

### U4. Hybrid Category card grid, Tag wrapping pill flow, and overflow menus

- **Goal:** Replace `CategoryRows` and `TagRows` with a compact 3-column Category card grid and a wrapping Tag pill flow with always-visible isolated checkboxes, transaction-count links, and `...` overflow menus that capture button refs for focus restoration.
- **Requirements:** R1, R2, R5, R7, R10
- **Dependencies:** U2, U3
- **Files:**
  - Create `components/categories/category-grid.tsx`
  - Create `components/tags/tag-pill-flow.tsx`
  - *Test seam:* Pure range-selection and filter logic is tested in `U2` and `lib/transaction-list.test.ts`; layout density, hit-area isolation, and menu focus restoration are verified once mounted in `U5` via `bun run build` and manual browser testing.
- **Approach:**
  1. Build `components/categories/category-grid.tsx` (`R1`, `R2`, `R5`, `R7`, `KTD6`): responsive grid (`grid gap-3 sm:grid-cols-2 lg:grid-cols-3`) of compact flat `rounded-2xl bg-card ring-1 ring-foreground/10` cards (highlighted subtly with `ring-primary/50 bg-primary/5` when selected, preserving light/dark parity) using a 2-row card layout so category names are never crushed on 2- or 3-column screens:
     - Row 1 holds the left `<Checkbox className="after:inset-0" />` with `select-none` wrapper and `onPointerDown` + `onKeyDown` (`" "`) Shift-key tracking (resetting on blur/completion), icon well (`DynamicIcon`), `min-w-0 flex-1 truncate` category name with `title={cat.name}`, and the right-aligned compact `...` `DropdownMenu` holding `Edit` and `Delete` (capturing `moreButtonRef.current` as focus trigger).
     - Row 2 holds the transaction-count `<Link>` styled with `buttonVariants({ variant: "ghost", size: "xs" })` to `/transactions?category=<name>&range=all`, aligned cleanly below the name.
     - The `Other` (`is_system === 1`) card omits both the checkbox and `...` menu, displays its `System default` `<Badge variant="secondary">` in row 1, and keeps its transaction-count `<Link>` in row 2.
  2. Build `components/tags/tag-pill-flow.tsx` (`R1`, `R2`, `R5`, `R7`, `KTD6`): wrapping container (`flex flex-wrap gap-2`) of compact `max-w-full rounded-4xl bg-card ring-1 ring-foreground/10` pills (selected state `ring-primary/50 bg-primary/5`).
     - Each pill renders cleanly separated sibling targets: `<Checkbox className="after:inset-0" />` with Shift+Click/Shift+Space tracking, `min-w-0 truncate` tag name with `title={tag.name}`, compact transaction-count `<Link>` to `/transactions?tag=<name>&range=all`, and compact `...` `DropdownMenu` holding `Rename` and `Delete` (capturing `moreButtonRef.current`).
  3. Leave `category-rows.tsx` and `tag-rows.tsx` intact until `U5` replaces their imports in `categories-tags-view.tsx`.
- **Patterns to follow:** `components/accounts/account-card.tsx` (`AccountCardActions` `moreButtonRef` + `DropdownMenu`), `components/accounts/accounts-view-sections.tsx` (canvas grid without outer `<Card>`), `components/transactions/transaction-row.tsx` (Shift+Click ref), `DESIGN.md` Warm Bankbook tokens.
- **Test scenarios:**
  - Test expectation: none — component layout, hit-area separation, and menu focus restoration require real-browser verification under `## Verification Contract` (pure selection math is unit-tested in `U2`).
- **Verification:** `bun run typecheck` and `eslint` pass with every component at `CC <= 4` (full Fallow dead-code audit, legacy row deletion, and browser verification run in `U5`).

### U5. Bulk-delete dialogs, focus restoration, and `/categories` view integration

- **Goal:** Implement host-keyed bulk-delete dialogs for Categories and Tags, harden single-item editors/delete dialogs for `DropdownMenu` focus restoration and pending-close guards, and wire `nuqs` URL state, selection, toolbar, and canvas states into `CategoriesTagsView`.
- **Requirements:** R1, R2, R3, R4, R5, R6, R7, R8, R9, R10
- **Dependencies:** U1, U2, U3, U4
- **Files:**
  - Modify `components/categories/taxonomy-ui.ts`
  - Modify `components/categories/category-editor.tsx`
  - Modify `components/tags/tag-editor.tsx`
  - Create `components/categories/bulk-delete-dialogs.tsx`
  - Modify `components/categories/categories-tags-view.tsx`
  - Delete `components/categories/category-rows.tsx`
  - Delete `components/tags/tag-rows.tsx`
  - *Test seam:* All pure state derivations (reconciliation, replacement options, filtering) are unit-tested in `U2`; end-to-end dialog lifecycle, URL Back/tab-switch transitions, and API mutations are verified via `bun run build` and the real-browser checks in `## Verification Contract`.
- **Approach:**
  1. Update `EditorFocus` in `components/categories/taxonomy-ui.ts` so `trigger` is `HTMLButtonElement | null`.
  2. Update `CategoryEditor` / `DeleteCategoryDialog` (`components/categories/category-editor.tsx`) and `TagEditor` / `DeleteTagDialog` (`components/tags/tag-editor.tsx`) per `KTD6` and `R10`:
     - Support nullable `trigger` in `finalFocus={() => (trigger?.isConnected ? trigger : fallback.current)}`.
     - Add `finalFocus`, `isPending` close guard (`onOpenChange` + disabled `Cancel`), and an `onDeleted(id)` callback to `DeleteCategoryDialog` and `DeleteTagDialog` so single-deleting a checked item prunes it from `selectedIds`.
  3. Create `components/categories/bulk-delete-dialogs.tsx` (`KTD5`, `KTD7`, `R8`, `R9`):
     - `BulkDeleteCategoriesDialog`: accepts snapshotted `selectedIds` from the `TaxonomyOperation` payload plus live `categories`, `trigger`, `fallback`, and `onCompleted`; derives live `selectedCategories` via `resolveSelectedItems` (calling `setOpen(false)` explicitly rather than masking `open` if reconciled count hits `0`), shows singular/plural title, scrollable selected-name list, exact summed transaction impact, always-visible Replacement `<Select items={replacementItems}>` built with `buildBulkCategoryReplacementOptions` + `resolveBulkReplacementValue` (no phantom fallback), inline error `<Alert>`, `isPending` close/Cancel guard, `onError` invalidation of `["categories"]`, and `onSuccess` invalidation + `onCompleted()`.
     - `BulkDeleteTagsDialog`: same snapshotted-IDs live reconciliation, explicit `setOpen(false)` on zero reconciled items, host-keyed, error-invalidation, and `isPending` guard structure; uses exact `formatTxCount` when 1 tag is selected, `"Removes N tag assignments across your transactions; transactions remain intact."` when 2+ tags have `totalAssignments > 0`, and omits the impact sentence when total is `0` (`AE4`).
  4. Rewrite `components/categories/categories-tags-view.tsx` (`R1`–`R10`, `KTD4`, `KTD7`) staying well under 500 lines and `CC <= 4` per function, and delete `components/categories/category-rows.tsx` and `components/tags/tag-rows.tsx` after confirming via `bunx fallow dead-code` they have no remaining importers:
     - Replace `useQueryState("tab", ...)` with `useQueryStates({ tab, q, usage })`; store selection state keyed by `{ tab, ids }` (treating selection as empty whenever `selection.tab !== activeTab` and scoping `lastClickedIdRef` to the active tab) so browser Back/Forward tab navigation never resurfaces stale selection from the other tab, and on tab change to a different tab call `setUrlState({ tab: nextTab, q: "", usage: "all" })`, clear selection, and reset `lastClickedIdRef`.
     - Remove outer `<Card>` wrappers (`CategoriesTabCard`, `TagsTabCard`); render canvas-level states matching `/accounts` (hide toolbar on `isError` and true-empty `items.length === 0`; show toolbar with disabled `Select all visible` during `isLoading`; render grid/pill-shaped skeletons; check true-empty before filtered-empty; `"Clear filters"` resets `q: "", usage: "all"` while preserving `selectedIds`).
     - Wire `TaxonomyToolbar`, `CategoryGrid`, `TagPillFlow`, Shift+Click range selection (`resolveRangeSelectionIds` scoped to `visibleSelectableIds`, clearing `lastClickedIdRef` on Clear / tab switch / delete), and host-keyed `TaxonomyOperationDialog` with `bulk-delete-categories` and `bulk-delete-tags` variants.
- **Patterns to follow:** `components/categories/categories-tags-view.tsx` (`TaxonomyOperationDialog` host keying), `components/transactions/transactions-view-hooks.ts` (`nuqs` `useQueryStates`), `components/accounts/accounts-view-sections.tsx` (canvas empty/error/loading states), `docs/solutions/ui-bugs/base-ui-dialog-content-key-remount-sticks-open.md`.
- **Test scenarios:**
  - Test expectation: none — React view integration and Base UI dialog/focus lifecycles have no automated DOM runner in this repo; all pure helpers are tested in `U2`, Go routes in `U1`, and interactive flows (`AE1`–`AE6`) are verified in a real browser under `## Verification Contract`.
- **Verification:** `bun run typecheck`, `bun run check:types`, `bun run lint`, `bunx fallow audit --format json --quiet --explain --gate-marker agent`, and `bun run build` all pass; all six Acceptance Examples (`AE1`–`AE6`) pass in browser verification.

---

## Verification Contract

| Gate | Command / Check | Scope & Pass Criterion |
| --- | --- | --- |
| Go domain & bulk route tests | `go test -count=1 ./internal/... ./cmd/... ./app/api/categories/delete ./app/api/tags/delete` | All existing and new bulk-delete domain/route tests pass (never run root `go test ./...`) |
| Go route static analysis | `while IFS= read -r f; do go vet "$f" || exit 1; done < <(find app/api -name 'route.go' | sort)` | Zero `go vet` diagnostics across all `goRoutes` files |
| TypeScript unit tests | `bun test` | All tests in `lib/taxonomy-list.test.ts` and existing suites pass |
| TypeScript & generated types check | `bun run typecheck && bun run check:types` | Zero type errors and generated API types stay in sync |
| Lint & Fallow quality gate | `bun run lint` and `bunx fallow audit --format json --quiet --explain --gate-marker agent` | Zero ESLint errors/canonical-class warnings, zero new Fallow `fail` findings (`CC <= 4`, `< 500` lines, zero dead code or boundary violations) |
| Full Next.js + `goRoutes` build | `bun run build` | Production build compiles all Next.js routes and Go route binaries cleanly |
| Manual browser verification (`http://127.0.0.1:3000/categories`) | Verify in light and dark modes on desktop (1280px) and narrow (~390px) viewports | (1) 3-col Category cards + wrapping Tag pills with no outer `<Card>` and no excessive whitespace; (2) Search `?q=` + `All/Used/Unused` `?usage=` restore on Back from `/transactions` and clear on tab switch (`AE6`); (3) `Select all visible` indeterminate minus icon, `Other`-only disabled state (`AE2`), Shift+Click range select, and focus retention across `0 <-> 1+` swap and `Clear` (`AE1`); (4) Clicking item names/backgrounds does nothing, checkbox clicks never trigger adjacent links/menus; (5) Bulk delete Categories (replacement `<Select>` displays labels, reassigns transactions/extractions, `AE3`) and Tags (accurate assignment copy, `AE4`); (6) Open -> Cancel -> Reopen works cleanly on single and bulk delete dialogs without sticking open and restores focus to `...` / Bulk Delete / fallback button |

---

## Definition of Done

- All five implementation units (`U1`–`U5`) are implemented with every requirement (`R1`–`R10`) and acceptance example (`AE1`–`AE6`) satisfied.
- Replaced legacy row components (`components/categories/category-rows.tsx`, `components/tags/tag-rows.tsx`) and any dead-end or experimental code from implementation are removed so `bunx fallow audit` reports zero unused files or exports.
- Every automated gate in `## Verification Contract` passes with zero errors or newly introduced Fallow failures.
- Manual browser verification confirms light/dark visual polish, checkbox hit-area isolation, keyboard focus continuity, and Base UI dialog open -> cancel -> reopen behavior.
