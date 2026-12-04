# Frontend UI Monolith Decomposition

## Problem Statement

Several core frontend views—manual import, transaction ledger, transaction list, triage rules settings, and the account form dialog—have grown into 600–915 line single-file monoliths that mix layout, multi-step wizard flows, data fetching, bulk selection, validation, and mutation orchestration. This makes it slow and error-prone for engineers to modify one feature (such as the manual import preview table or skipped-draft recovery) without risking regressions in unrelated UI sections.

## Solution

Decompose the five oversized frontend monoliths into focused, single-responsibility UI components and domain-aligned helpers while preserving all existing user-facing workflows, keyboard/accessibility behavior, and visual styling.

## User Stories

1. As a frontend engineer, I want the manual import wizard's prompt builder step extracted into its own component, so that I can update prompt generation or clipboard feedback without touching the preview or receipt flows.
2. As a frontend engineer, I want the manual import wizard's preview summary, currency-mismatch warning, validation banner, and preview table extracted into a dedicated preview step component, so that Step 3 matches the clean boundary already established by Step 2.
3. As a frontend engineer, I want the manual import completion receipt extracted into a dedicated component, so that post-import feedback is isolated from wizard navigation.
4. As a user importing transactions manually, I want all three wizard steps, clipboard copy feedback, currency warnings, and import confirmation to behave identically after decomposition, so that my import workflow is uninterrupted.
5. As a frontend engineer, I want the transaction ledger page shell separated from its dialog orchestration and ledger freshness polling, so that adding or editing a modal does not require reading the entire page component.
6. As a frontend engineer, I want the transaction list's bulk action toolbar, Combine menu, and bulk delete confirmation extracted from the list body, so that row rendering and bulk operations evolve independently.
7. As a frontend engineer, I want filter-option derivation and shift-click range selection extracted from the transaction list component into focused helpers/hooks, so that list rendering remains declarative and easy to scan.
8. As a user reviewing transactions, I want shift-click range selection, bulk delete, and Combine to work seamlessly across pages and filters, so that triaging large batches stays fast.
9. As a frontend engineer, I want the triage rules settings tab split into separate Learned Sender Policies and Ignored Emails section components, so that email admission policy management and ignored-email recovery can be maintained independently.
10. As a user managing email admission rules, I want to view and update learned sender policies and promote ignored emails without any change to layout or feedback messages, so that my triage settings remain predictable.
11. As a frontend engineer, I want the account form dialog's field parsing, cross-tab validation, and tab panels separated from the dialog shell, so that adding account fields or billing-cycle options does not bloat the modal.
12. As a user creating or editing an account, I want cross-tab validation to still focus the tab containing an invalid field, so that I can immediately fix input errors.

## Implementation Decisions

- **Manual import wizard:** Keep the top-level wizard view as a thin step-router and header shell. Extract Step 1 (prompt builder and clipboard copy), Step 3 preview (summary stats, currency mismatch, validation, preview table, and submit), and Step 3 receipt into sibling components under the import feature module.
- **Transaction ledger view:** Extract ledger freshness polling and modal/dialog orchestration (add transaction, Combine, inspector drawer, skipped-draft review) into dedicated subcomponents or hooks so the page view focuses on layout and tab switching between transactions and skipped drafts.
- **Transaction list:** Extract the bulk action bar (selection count, Combine dropdown, bulk delete confirmation) into a dedicated toolbar component, and extract filter-option building and shift-click range selection into pure helper/hook modules.
- **Triage rules settings tab:** Split the tab into two sibling section components—one for Learned Sender Policies and one for Ignored Emails—each owning its own list presentation and row actions.
- **Account form dialog:** Separate the form's pure payload parsing and validation helpers from the dialog container, and split the two tab panels into focused subcomponents.
- **No visual or behavioral changes:** All extracted components preserve existing props contracts at the page boundary, ARIA attributes, and Tailwind/shadcn styling.

## Testing Decisions

- **What makes a good test:** Test pure extracted logic (payload parsing, filter-option derivation, range selection, validation) through inputs and outputs without asserting internal React component structure or DOM implementation details.
- **Modules to test:** Extracted pure helpers for account form parsing/validation, transaction list filter options and range selection, and manual import preview calculations.
- **Prior art:** Follow the existing pure TypeScript unit test pattern used in the shared library tests (`lib/*.test.ts`), alongside full production typecheck and Next.js build verification.

## Out of Scope

- Introducing a new browser or React Testing Library harness (unless separately approved).
- Redesigning UI layouts, changing copy, or altering backend API contracts.
- Refactoring Zustand stores or TanStack Query invalidation patterns (covered in sibling specs).

## Further Notes

- Execute this decomposition in small, per-feature PRs (one per monolith) so each diff is easy to review and verify against the running app.
