---
title: Transaction List Note Indicator - Plan
type: feat
date: 2026-12-31
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Transaction List Note Indicator - Plan

## Goal Capsule

- **Objective:** Users scanning the transaction list can tell which transactions have a note, read the full note without leaving the list, and open the transaction inspector directly on the Note tab to edit it.
- **Means:** Add a focusable note icon button beside the remark in `TransactionRow` with a wrapped, height-capped tooltip and click hint (KTD1, KTD2), and carry an optional initial inspector tab through the existing review session into `TransactionForm` (KTD3).
- **Authority hierarchy:** Product Contract `R<N>` entries own user-facing behavior; Planning Contract `KTD<N>` entries own implementation mechanisms within those constraints; Implementation Units execute both without overriding either.
- **Execution profile:** Single PR, Lightweight depth, 2 dependency-ordered units (`U1`–`U2`).
- **Stop conditions:** Stop and surface if separating the note button from the row inspect control cannot preserve existing row-click, checkbox, and review-control behavior and accessibility, or if the tooltip cannot stay open while a pointer scrolls long note content.
- **Completion owner:** `ce-work` (or an implementing developer) executes `U1`–`U2`, passes the Verification Contract, and satisfies the Definition of Done.

## Product Contract

### Summary

Add a note indicator to transaction list rows that have a non-empty note. Hovering or keyboard-focusing the icon shows the full wrapped note plus an "open full note" hint in a height-capped, internally scrollable tooltip; activating the icon opens that transaction's inspector on the Note tab. Rows without a note look and behave as they do today.

### Problem Frame

Magic Enrich and manual edits can attach a note to a transaction, but the transaction list hides whether a note exists. Users must open transactions one by one to find notes, even though the ledger search can already match note text once they know what to search for.

### Key Decisions

- **Note icon plus hover/focus tooltip** — Show a compact note icon beside the remark and reveal its content on hover or focus (session-settled: user-directed — chosen over inline preview, expandable row, and rich popover: keeps list rows compact while exposing a note on demand). Governs R1, R2, R3.
- **Full note text in the tooltip** — Render the complete note text rather than a short preview (session-settled: user-directed — chosen over short preview and first-line-only: users can read the whole note before opening the inspector). Governs R3.
- **Height-capped tooltip with internal scrolling** — Cap unusually long tooltip content and scroll inside it (session-settled: user-directed — chosen over growing to full length and truncating: preserves the full note without an oversized popup). Governs R3.
- **Click note icon opens the inspector on the Note tab** — Make the indicator an entry point to the full editable note (session-settled: user-directed — chosen over a hover-only indicator: clicking is the direct path to the inspector's Note tab). Governs R4.
- **Note-visibility scope only** — Limit this work to list note visibility and leave source-email content search for follow-up (session-settled: user-directed — chosen over bundling source-email search: keeps this change coherent). Governs R6.

### Requirements

**Row Indicator and Tooltip**

- R1. `TransactionRow` shows a compact note icon beside the remark only when the transaction's `note` has non-whitespace content; rows with a null, empty, or whitespace-only note render unchanged.
- R2. The note icon is a focusable button with an accessible name identifying the note action and transaction, and it activates on click, Enter, or Space.
- R3. Hovering or keyboard-focusing the note icon opens a tooltip containing the full original note text with line breaks preserved and long lines wrapped, plus the hint `Click to open full note`; unusually long notes cap the tooltip content height and scroll internally, and the tooltip remains visible while the pointer is over it so the note can be scrolled.
- R4. Activating the note icon opens that transaction's inspector with the Note tab selected; ordinary row activation, Previous/Next navigation, and save-and-advance continue to open the inspector on the Details tab.
- R5. Rows without a note keep their existing layout, accessible names, checkbox and review controls, and row-activation behavior.
- R6. Existing ledger search and filtering, including matching note text, is unchanged; searching source email content is not added.

### Acceptance Examples

- AE1. **Noted row interaction**
  - **Covers:** R1, R2, R3, R4
  - **Given:** A transaction list row has a multiline note.
  - **When:** The user hovers or keyboard-focuses the note icon, then activates it.
  - **Then:** The tooltip shows the full note and `Click to open full note`, and activation opens the inspector with the Note tab active and the note text visible; activating the row elsewhere still opens Details.
- AE2. **Long note and un-noted row**
  - **Covers:** R1, R3, R5
  - **Given:** One row has a note longer than the tooltip cap and another row has no note.
  - **When:** The long-note tooltip opens.
  - **Then:** The full text sits in a height-capped scroll region with the hint still visible, while the un-noted row shows no note icon and keeps its existing labels and controls.

### Scope Boundaries

- **Out of scope:** Inline note previews or editing notes in the list, changes to Magic Enrich note generation, API/schema changes, and note display changes on other views such as the dashboard, skipped list, or import preview.
- **Considered and not built:** A dedicated 44px minimum touch target and explicit coarse-pointer tooltip suppression for the note icon — the row's existing icon controls use the same compact button sizing, and a tap already opens the full note in the inspector's Note tab; revisit if mobile testing shows missed taps or stray tooltips on touch.
- **Deferred to Follow-Up Work:** Searching source email message content as a separate follow-up; current note-text search stays untouched.

## Planning Contract

### Key Technical Decisions

- KTD1. **Sibling note button with a stretched primary inspect control** — The row's primary inspect control currently wraps the whole row content, so a note button inside it would be nested interactive content. Keep one accessible primary inspect button with its existing label, use a stretched hit area (or equivalent sibling layout) so row clicks still open Details, and render the note button as a sibling above that hit area inline beside the remark; checkbox and review control stay independently clickable. Rows without a note keep the same rendered layout. Governs R1, R2, R4, R5.
- KTD2. **Base UI tooltip with an inner scroll region and persistent hint** — Build on the existing `Tooltip`, `TooltipTrigger`, and `TooltipContent` primitives in `components/ui/tooltip.tsx`, using the note button as the trigger. Lay out the popup as a column with the capped, vertically scrollable note region (wrapping text with preserved line breaks) above a hint line outside the scroll region so the hint never scrolls away. Keep the popup hoverable so the pointer can move into it and scroll. Keyboard users get the same reach to a long note: while the tooltip is open with focus on the note button, scroll keys (arrow keys, Page Up/Down, Home/End) scroll the capped note region and the tooltip stays open, while Enter and Space still activate the button. Gate visibility on the trimmed note while rendering the original text. Governs R1, R2, R3.
- KTD3. **Carry an optional initial tab on the review open request** — Extend `useTransactionReview`'s open request and session state with an optional initial tab defaulting to Details (`details` or `note`), and pass it through `TransactionInspectorDrawer` → `InspectorBody`/`InspectorForm` → `TransactionForm` as the Tabs initial value on mount. Add an `onOpenTransactionNote` action through `TransactionList` to `TransactionsView`, wired to open the row's transaction with the Note tab; existing row-select, navigation, and save-and-advance paths call open without a tab and keep Details. No backend or generated API type changes are needed because `TransactionListItem.note` already exists. Governs R4, R6.

### High-Level Technical Design

```mermaid
flowchart LR
  NoteClick["Row note button"] --> NoteAction["onOpenTransactionNote"]
  NoteAction --> View["TransactionsView"]
  View -->|"open(id, note)"| Review["useTransactionReview session"]
  RowClick["Row inspect action"] -->|"open(id, details)"| Review
  Review --> Drawer["TransactionInspectorDrawer"]
  Drawer --> Inspector["InspectorBody / InspectorForm"]
  Inspector --> Form["TransactionForm initial tab"]
```

### Sources & Research

- `components/transactions/transaction-row.tsx` and `components/transactions/transaction-row.test.tsx` — current row layout, primary inspect button, accessible labels, and `renderInDom` test pattern.
- `components/ui/tooltip.tsx`, `components/icon-tooltip.tsx`, and `components/providers.tsx` — existing Base UI tooltip primitives and global provider.
- `hooks/use-transaction-review.ts`, `components/transactions/transaction-inspector-drawer.tsx`, `components/transactions/transaction-inspector-form.tsx`, and `components/transactions/transaction-form.tsx` — inspector open session and Tabs wiring.
- `components/transactions/transaction-list.tsx` and `components/transactions/transactions-view.tsx` — list action props and `review.open` wiring.
- `lib/api/types.generated.ts` (`TransactionListItem.note`) and `internal/domain/transactions.go` — note field already exists and list search already matches note text.

## Implementation Units

### U1. Inspector Note-Tab Open Path

- **Goal:** Let an inspector open request select the Note tab on mount while every existing open path continues to default to Details.
- **Requirements:** R4
- **Dependencies:** None
- **Files:**
  - Modify: `hooks/use-transaction-review.ts`
  - Modify: `components/transactions/transaction-inspector-drawer.tsx`
  - Modify: `components/transactions/transaction-inspector-form.tsx`
  - Modify: `components/transactions/transaction-form.tsx`
  - Test: `hooks/use-transaction-review.test.tsx` (hook probe verifies tab intent and defaults; misses real drawer rendering)
  - Test: `components/transactions/transaction-form.test.tsx` (DOM test verifies initial tab rendering; misses hook and view wiring)
- **Approach:**
  1. Extend the review session and open API to accept an optional initial tab defaulting to Details, expose that intent to the drawer, and clear it on close.
  2. Pass the initial tab through the drawer and inspector body into `TransactionForm`, which applies it as the Tabs initial value on mount while preserving its existing tab value/change props for Add Transaction and Manual Merge.
  3. Keep Previous/Next navigation and review-write advance opening transactions without a tab so they land on Details; ensure reopening the same transaction via the note action after close applies the Note request.
- **Test Scenarios:**
  - Opening a transaction with the Note target exposes that transaction with Note as the initial tab; closing clears both the transaction and tab intent.
  - Opening without a tab and navigating to a neighboring transaction expose the Details default, not a prior Note request.
  - Rendering `TransactionForm` with a Note initial tab marks the Note tab active and shows the Note textarea; omitting the tab keeps Details active.
- **Verification:** The new hook and form tests pass, and `bun run typecheck` accepts existing `TransactionForm` and review callers without changes.

### U2. Row Note Indicator, Tooltip, and Click Wiring

- **Goal:** Show the note icon and tooltip on noted rows and open the inspector on the Note tab when the icon is activated.
- **Requirements:** R1, R2, R3, R4, R5, R6
- **Dependencies:** U1
- **Files:**
  - Modify: `components/transactions/transaction-row.tsx`
  - Modify: `components/transactions/transaction-list.tsx`
  - Modify: `components/transactions/transactions-view.tsx`
  - Test: `components/transactions/transaction-row.test.tsx`
- **Approach:**
  1. Restructure the row per KTD1 so the note button is a sibling interactive control beside the remark while the primary inspect control keeps its accessible label and row-click behavior; preserve the existing layout for rows without notes.
  2. Implement the tooltip per KTD2 with the icon button trigger, full original note text in a capped scroll region, persistent `Click to open full note` hint, hoverable popup, and keyboard scroll handling that keeps focus on the trigger and the tooltip open while scroll keys move the note region; give the button an accessible name naming the transaction note action and call the note-open callback on activation without invoking row inspect.
  3. Add `onOpenTransactionNote` to the list action props and pass it through the list body to the row; wire it in `TransactionsView` to open the transaction with the Note tab while ordinary row selection stays on the Details default.
- **Test Scenarios:**
  - A row with a multiline note renders a note button whose accessible name identifies the transaction; hovering or focusing it reveals a tooltip with every note line preserved and the exact hint `Click to open full note`.
  - The tooltip's note region carries wrapping, capped-height, and vertical-scroll styling; a long unbroken note remains present in full inside that region while the hint stays outside it.
  - With the tooltip open from keyboard focus on a long note, pressing a scroll key moves the note region's scroll position without closing the tooltip or triggering the note-open callback, while Enter and Space still invoke the note-open callback.
  - A row with a null, empty, or whitespace-only note renders no note button and keeps the existing inspect label, checkbox label, amount, and kind icon unchanged.
  - Clicking the note button calls only the note-open callback with the transaction id; activating it with Enter or Space does the same.
  - Activating the primary row inspect control still calls the row-select callback and not the note callback, and the checkbox and review control remain independently operable.
- **Verification:** Row tests pass for all transaction kinds and note cases, `bun run typecheck` and `bun run lint` pass, and a browser smoke check confirms hover/focus tooltip, pointer and keyboard long-note scrolling, click-to-Note-tab, and unchanged un-noted rows.

## Verification Contract

| Check | Command | Scope / Gate |
|---|---|---|
| Frontend tests | `bun test` | U1, U2 — hook tab intent, form initial tab, row indicator, tooltip content, callbacks, and existing row regressions |
| TypeScript typecheck | `bun run typecheck` | All units and untouched callers |
| Lint, format, and Fallow audit | `bun run lint` | All units — no new Fallow fail findings or suppressions |
| Browser smoke check | `bun run dev`, then exercise a ledger with noted, un-noted, and long-note rows | Full flow — hover/focus tooltip, pointer and keyboard internal scroll, click opens Note tab, row click, Previous/Next, and rows without notes stay unchanged |

## Definition of Done

- `U1` and `U2` are implemented and trace to `R1`–`R6` and `AE1`–`AE2` without changing ledger search, backend endpoints, or generated API types.
- Every check in the Verification Contract passes with zero new Fallow findings and no added suppressions.
- The browser smoke check confirms noted rows show the icon and full-text tooltip, long notes scroll inside the cap with both pointer and keyboard, clicking the icon opens the Note tab, and un-noted rows stay unchanged.
- Abandoned experimental code, temporary styling, and scratch files are removed from the diff.
