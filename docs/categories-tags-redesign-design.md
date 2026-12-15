# Categories & Tags Page Redesign

Redesign the `/categories` page to eliminate the excessive horizontal whitespace of its current single-column list by adopting a hybrid layout—a compact 3-column card grid for Categories and a natural-width wrapping pill flow for Tags—placed directly on the page canvas without an outer wrapper card. Add instant client-side name search paired with an All / Used / Unused usage filter (synced to URL query parameters via `nuqs` and cleared on tab switch) and bulk deletion powered by always-visible checkboxes, a `TransactionList`-style toolbar-to-bulk-bar swap, and new atomic Go bulk-delete endpoints (`POST /api/categories/delete` and `POST /api/tags/delete`).

## Terms

- **Taxonomy item**: A category or tag managed on the `/categories` page. *Avoid:* `label`, `bucket`.
- **System default**: The built-in `Other` category (`is_system = 1`), which is read-only, cannot be deleted, and serves as the fallback replacement category. *Avoid:* `locked category`, `protected category`.
- **Bulk bar**: The compact pill control group showing selected count (including any hidden-by-filter count), Clear, and Delete selected. *Avoid:* `floating footer`, `selection drawer`.

## Why

The current Categories & Tags page renders a single-column list inside a full-width card on a 1152px desktop workspace, leaving excessive empty horizontal whitespace between each item's short name and its right-aligned actions. The page also lacks search/filtering and bulk deletion, making cleanup of multiple categories or tags slow and repetitive. The goal is to update `/categories` with a denser layout free of excessive whitespace while introducing search and bulk delete.

## Locked decisions

### 1. Hybrid layout: compact 3-column card grid for Categories, wrapping pill flow for Tags

**Decision:** Replace the single-column rows with a responsive 3-column card grid (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`) for Categories and a wrapping pill/chip flow (`flex flex-wrap gap-2`) for Tags.

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| A. Uniform compact multi-column card grid (3–4 columns on desktop) for both Categories and Tags | mixed | good | good | - |
| **B. Hybrid: compact 3-column card grid for Categories, wrapping pill/chip flow for Tags** | **good** | **mixed** | **good** | **-** |
| C. Multi-column compact row directory (2–3 dense columns inside a single outer card) | mixed | mixed | good | - |
| D. Side-by-side split view (Categories and Tags visible together on desktop, removing tabs) | mixed | mixed | mixed | - |

**Why this won and why alternatives lost:**
- **Chosen (B):** Categories carry custom Lucide icons, a `System default` badge on `Other`, and heavier edit drawers, so a compact 3-column `rounded-2xl` card grid gives them balanced breathing room without the empty middle gap. Tags are short plain-text labels with only a transaction count, so a wrapping `rounded-4xl` pill flow sizes each tag to its content width with zero wasted whitespace on short names like `Tax` or `Trip`. Its weakest axis is technical correctness: maintaining two distinct item components (`CategoryGrid` and `TagCloud`/pills) and their selection treatments across tabs rather than one shared grid component.
- **Rejected (A):** A uniform fixed-width card grid leaves unnecessary internal whitespace inside short tag names, making the Tags tab feel sparser than natural chips.
- **Rejected (C):** Multi-column newspaper-style rows inside one card reflow awkwardly while searching/filtering and have cramped focus order and wrapping when names are long.
- **Rejected (D):** Removing tabs for a side-by-side split breaks existing `?tab=` deep links, creates competing toolbars on desktop, and collapses back to stacked lists on narrower viewports.

### 2. Atomic backend bulk delete with one shared replacement category for Categories

**Decision:** Bulk-deleting categories lets the user choose a single shared surviving replacement category in the confirmation dialog (defaulting to `Other` and excluding every category in the batch) and executes the reassignment and deletion inside one atomic Go database transaction (`POST /api/categories/delete`). Bulk-deleting tags uses a matching atomic endpoint (`POST /api/tags/delete`).

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A. Pick one shared replacement category (defaulting to Other, excluding selected items) and execute in one atomic backend bulk-delete endpoint (same atomic endpoint for tags)** | **good** | **good** | **good** | **good** |
| B. Always reassign bulk-deleted categories to Other with no replacement picker, via one atomic backend endpoint | mixed | good | good | good |
| C. Let the user pick a separate replacement category per selected item in the dialog, via one atomic backend endpoint | poor | mixed | good | good |
| D. Reuse the existing single-item DELETE endpoints in a frontend loop with one shared replacement picker | mixed | poor | poor | mixed |

**Why this won and why alternatives lost:**
- **Chosen (A):** Best or tied on every axis; it costs nothing here beyond two small Go endpoints mirroring `POST /api/transactions/delete`. Defaulting the replacement picker to `Other` makes quick pruning a single confirmation click while still supporting bulk-merging multiple obsolete categories into one surviving category. Executing inside one GORM transaction prevents partial mutations if validation fails or a concurrent edit occurs.
  - **Categories endpoint (`POST /api/categories/delete`):** Accepts `{ "categoryIds": string[], "replaceWithCategory"?: string }` and returns `{ "deletedCount": number }`. Inside one DB transaction: trim/dedupe IDs (reject empty), load all targeted categories (fail if any ID is missing), reject if any target has `is_system = 1`, resolve `replaceWithCategory` (defaulting to `Other` when blank), reject if the replacement category does not exist or is itself in the deletion batch, bulk-update `transactions.category_id` (and `updated_at_utc`) and `email_extractions.category` from all deleted categories to the replacement category, and delete all targeted rows from `categories`.
  - **Tags endpoint (`POST /api/tags/delete`):** Accepts `{ "tagIds": string[] }` and returns `{ "deletedCount": number }`. Inside one DB transaction: trim/dedupe IDs (reject empty), verify/delete targeted rows from `tags` (removing their `transaction_tags` links while leaving transactions intact), and return the count deleted.
  - **Cache invalidation:** Both mutations invalidate `["categories"]` / `["tags"]`, `["transactions"]`, and `["spending"]` via `useTaxonomyInvalidation`, then clear selection and close the dialog.
- **Rejected (B):** Hardcoding `Other` forces users who want to consolidate several redundant categories into an existing category to delete them one by one.
- **Rejected (C):** Per-item replacement dropdowns turn the bulk confirmation dialog into a tedious form when deleting 5+ items and complicate validation.
- **Rejected (D):** A frontend loop over single-item `DELETE` endpoints sends N round-trips and risks partial deletes on mid-batch failure.

### 3. Always-visible checkboxes paired with a compact `...` menu for single-item actions

**Decision:** Render an always-visible `<Checkbox>` on every selectable category card and tag pill (matching `/transactions`), paired with a compact `...` `DropdownMenu` button for single-item `Edit`/`Rename` and `Delete`. Omit both the checkbox and `...` menu on the read-only `System default` (`Other`) category card.

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| A. Explicit Select mode toggle in the toolbar: normal view hides checkboxes (compact `...` menu or icon buttons on items for Edit/Delete); clicking Select reveals checkboxes and lets clicking anywhere on a selectable card or tag pill toggle selection | good | mixed | good | - |
| **B. Always-visible checkboxes on every selectable category card and tag pill (matching `/transactions`), paired with a compact `...` menu for Edit/Delete** | **mixed** | **good** | **good** | **-** |
| C. Hover-reveal checkboxes and Edit/Delete icons at rest, locking all checkboxes visible once at least one item is selected | mixed | mixed | good | - |

**Why this won and why alternatives lost:**
- **Chosen (B):** Keeps one consistent selection model across the app—matching `/transactions`'s always-visible checkboxes with zero extra mode toggle—and collapses per-item `Edit`/`Rename` and `Delete` into a compact `...` dropdown so cards and tag pills stay tight. Its weakest axis is user experience: permanent checkboxes add slight visual weight to compact tag pills even when the user is only browsing. Support Shift+Click range selection on checkboxes using the existing `resolveRangeSelectionIds` helper, scoped to currently visible selectable IDs (excluding `Other`).
- **Rejected (A):** Introducing a dedicated "Select" mode adds an extra click before selecting and creates a second bulk-selection interaction model separate from `/transactions`.
- **Rejected (C):** Hover-reveal controls hide bulk-selection affordances on touch devices, reduce discoverability, and risk layout shift inside compact wrapping tag pills.

## Routine choices

- **Search + usage filter toolbar (Q3):** Place an instant case-insensitive name search input alongside a compact `All / Used / Unused` usage filter (`Used` = `transaction_count > 0`, `Unused` = `transaction_count === 0`), computed client-side over the already-loaded `categoriesQuery()` / `tagsQuery()` arrays while preserving the backend's canonical sort order (`is_system ASC, sort_order ASC, LOWER(name) ASC` for categories; `LOWER(name) ASC, created_at_utc ASC` for tags). Provide a distinct filtered-empty state ("No categories/tags match your filter" with a "Clear filters" button) separate from the true-empty state.
- **Outer wrapper Card removed on both tabs (Q6):** Remove the outer `<Card>` and `<CardHeader>` wrappers from `CategoriesTabCard` and `TagsTabCard` (matching `/accounts`), so the tabs, toolbar, 3-column Category cards (`bg-card rounded-2xl ring-1 ring-foreground/10`), and wrapping Tag pills (`bg-card rounded-4xl ring-1 ring-foreground/10`) sit directly on the 1152px `PageLayout` canvas without nested card borders or wasted horizontal padding.
- **Toolbar swaps to Bulk bar on selection (Q7):** Mirror `TransactionList` (`components/transactions/transaction-list.tsx`): when zero items are selected, show the default toolbar (`Select all visible` checkbox + search input + `All / Used / Unused` segmented control); when 1+ items are selected, swap the toolbar into the pill-shaped Bulk bar (`Select all visible` checkbox + `N selected` status + `Clear` button + soft-destructive `Delete` button) while keeping the active filter applied to the visible grid/pills until selection is cleared or deletion finishes. Switching between `Categories` and `Tags` tabs clears selection.
- **Selection persistence and confirmation safety (Q5, reconciled with Q7):** Keep selection state intact if the underlying filtered list changes unexpectedly (e.g., via browser navigation or background refetch), reflect any off-screen count in the Bulk bar (`N selected (M hidden)` whenever selected IDs are outside the visible list), and list the exact selected item names (scrollable if long) plus total affected transaction count inside the bulk delete confirmation dialog. Because Q7 swaps out the search/filter bar while items are selected, normal interactive workflows require clearing selection before editing the search query or usage filter.
- **Dedicated click targets on cards and pills (Q8):** On each Category card and Tag pill, the `<Checkbox>` toggles selection, only the transaction-count `<Link>` navigates to `/transactions?category=<name>&range=all` or `/transactions?tag=<name>&range=all`, and the `...` `DropdownMenu` opens single-item Edit/Rename or Delete. Clicking the item name or card/pill background does nothing, preventing accidental navigations or selections and avoiding nested interactive elements. The `System default` (`Other`) card omits both the checkbox and `...` menu, displays its `System default` badge, and is excluded from `Select all visible`.
- **URL-synced filter state cleared on tab switch (Q9):** Sync the search query (`?q=`) and usage filter (`?usage=all|used|unused`) to the URL via `nuqs` (already imported in `categories-tags-view.tsx` for `?tab=`) so pressing browser Back after inspecting a category's or tag's transactions restores the filtered view. Switching between `categories` and `tags` clears both `?q=` and `?usage=` so a filter from one tab never produces a stale empty state on the other.

## Verified facts

- **Page entry and current layout:** `app/categories/page.tsx` renders `components/categories/categories-tags-view.tsx` (`CategoriesTagsView`) inside `PageLayout` (`max-w-6xl`, 1152px max width). Tabs (`categories` | `tags`) are already synced via `nuqs` (`useQueryState("tab", parseAsStringLiteral(TAB_VALUES).withDefault("categories"))`), and `New category` / `New tag` opens `CategoryEditor` (drawer) / `TagEditor` (dialog).
- **Data shapes and queries:** `categoriesQuery()` (`GET /api/categories`) returns the full `CategorySummary[]` (`id`, `name`, `icon`, `is_system`, `sort_order`, `transaction_count`, `created_at_utc`) sorted `is_system ASC, sort_order ASC, LOWER(name) ASC`. `tagsQuery()` (`GET /api/tags`) returns the full `TagSummary[]` (`id`, `name`, `transaction_count`, `created_at_utc`) sorted `LOWER(name) ASC, created_at_utc ASC`. Neither endpoint is paginated.
- **Domain delete rules:** In `internal/domain/categories.go`, `DeleteCategory` rejects `is_system == 1` ("The default 'Other' category cannot be deleted."), defaults empty replacement to `DefaultCategory` (`"Other"`), rejects deleting a category into itself, updates `transactions.category_id` + `updated_at_utc`, calls `reassignExtractionCategory` on `email_extractions.category`, and deletes the category row inside a single GORM transaction. In `internal/domain/tags.go`, `DeleteTag` deletes by ID from `tags` (with `transaction_tags` cleaned up without deleting transactions).
- **Existing bulk-delete API convention:** `app/api/transactions/delete/route.go` implements bulk delete as `POST /api/transactions/delete` accepting `{ "transactionIds": string[] }` and returning `{ "deletedCount": number }`. New bulk routes `app/api/categories/delete/route.go` and `app/api/tags/delete/route.go` follow this exact pattern.
- **Existing UI patterns & helpers:**
  - `components/transactions/transaction-list.tsx` swaps the default toolbar for `TransactionListBulkBar` (`rounded-4xl border border-border bg-card p-1`) when `selectedTransactions.length > 0`, and uses `resolveRangeSelectionIds` (`lib/transaction-list.ts`) for Shift+Click range selection.
  - `components/accounts/accounts-view-sections.tsx` places its responsive card grid directly on the `PageLayout` canvas with no outer wrapper `<Card>`.
  - `DESIGN.md` ("The Warm Bankbook") specifies flat hairline-ringed surfaces (`ring-1 ring-foreground/10`, no drop shadows), `rounded-2xl` cards, `rounded-4xl` pills/inputs/buttons, Manrope headings (`font-heading`), Inter body copy, soft destructive vermilion tint (`variant="destructive"`), and reserves `Sage Cash` / `Apricot Credit` strictly for accounts.

## Risks

- **Compact tag pill touch targets & visual density:** Always-visible checkboxes plus a `...` menu button inside wrapping tag pills require careful padding and gap sizing so pills remain genuinely compact while keeping checkbox, count link, and menu trigger cleanly clickable without misclicks on smaller screens.
- **Category replacement validation race:** If a user selects categories and leaves the confirmation dialog open while another tab deletes the chosen replacement category, the atomic backend transaction in `POST /api/categories/delete` must reject cleanly with an actionable error message shown inside the dialog without mutating any rows.
- **Deleting all custom categories:** If a user selects every custom category on the Categories tab, the replacement dropdown must still include `Other` (which is never selectable) as the valid fallback so the dialog never offers an empty replacement list.
- **Toolbar height jump on swap:** Because the default toolbar (search + usage filter) swaps into the Bulk bar on selection, matching their heights (`min-h-11` / consistent pill framing) prevents vertical layout shift of the cards or tag pills below.

## Deferred

None. No questions were deferred during the interview.

## Open threads

None. No discussion threads remain open.
