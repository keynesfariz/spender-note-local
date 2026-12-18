---
title: Amount Input Live Grouping and Configurable Number Separators - Plan
type: feat
date: 2026-12-18
topic: amount-input-and-number-separators
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Amount Input Live Grouping and Configurable Number Separators - Plan

## Goal Capsule

- **Objective:** Users can edit formatted amounts anywhere in CashNote without losing digits or manually stripping separators, and every amount displayed, entered, imported, or reported by the assistant follows their chosen thousand and decimal separators.
- **Means:** Persist preset thousand/decimal separators on `app_settings` (`KTD1`), centralize pure formatting/parsing/live-editing logic in `lib/number-format.ts` (`KTD2`), propagate settings globally via `useNumberFormat()` (`KTD3`), and share one controlled `AmountInput` across all forms (`KTD4`).
- **Product authority:** This Product Contract (`ce-brainstorm`); the entire request is one coherent work unit with no split-out surrounding areas.
- **Execution profile:** Single pull request (`execution: code`) landing U1 through U6 in dependency order.
- **Stop conditions:** Stop and ask the user if any migration constraint conflicts with existing local SQLite databases or if an unexpected caller relies on hardcoded `en-US` formatting.
- **Who finishes and ships:** `ce-work` or a human implementer executes U1 through U6 against the Verification Contract and Definition of Done.

---

## Product Contract

### Summary

CashNote will replace its blur-only amount formatting with a live-grouping amount input that reformats as you type while preserving caret position, paired with app-wide thousand and decimal separator settings in Locale Settings. Both separator settings use preset-only radio-button groups with automatic collision swapping, a live preview, and a default of comma thousand and dot decimal until changed. The configured separators apply across every amount input, UI display, chart, assistant output, and manual import surface.

### Problem Frame

Editing a formatted transaction amount currently corrupts the entered value. When a user opens an existing transaction showing `IDR 30,000` and types another `0` to produce `30,0000`, the input leaves the comma in place and the parser falls back to treating `,` as a decimal separator because `0000` is not a three-digit group. For zero-decimal currencies like IDR, trailing `.0000` is then stripped, silently converting `30,0000` into `30`. As a result, users have to manually delete every thousand separator before editing an amount.

At the same time, amount formatting across CashNote is fragmented and rigid. Display utilities hardcode US comma/dot formatting (`en-US`), non-transaction inputs (transfers, account initial balance, reconciliation) apply no grouping at all, and assistant preview cards divide by 100 regardless of currency exponent. Users who prefer regional conventions such as `10 000.00` or `10.000,00` have no way to configure separators consistently across the app.

### Key Decisions

- **Apply configurable separators to both display and input across the entire app** — Keeps every money surface consistent rather than mixing conventions between forms, ledger views, charts, assistant responses, and manual import. Governs R1, R6, R7, R8, R9, R10, R11. (session-settled: user-approved — chosen over input-only separators, country-derived separators, and editing-fix-only: user wants one consistent format everywhere.)
- **Live-group amount inputs as the user types** — Eliminates manual separator removal while keeping large numbers readable during entry. Governs R1, R2, R3, R4, R5. (session-settled: user-approved — chosen over unformat-on-focus and re-group-on-blur: immediate formatting matches expected finance-app ergonomics.)
- **Strict typing for currency decimals, smart parsing on paste** — Prevents invalid fractional input on zero-decimal currencies while letting users paste bank receipt strings without reformatting them first. Governs R2, R3, R4. (session-settled: user-approved — chosen over strict-everywhere and permissive-typing: balances typing safety with real bank-email copy/paste workflows.)
- **Preset-only radio-button groups for separators, no free-form custom input** — Expanded presets cover common international styles without invisible-space or unsafe-character states, and radio buttons scan faster than dropdowns for small option sets. Governs R6, R7. (session-settled: user-directed — chosen over dropdown selects, free-form custom text inputs, narrow 2-option toggle, and full currency-symbol customization: few options fit radio buttons cleanly and presets cover styles like `IDR 10 000.00` unambiguously.)
- **Default to comma thousand and dot decimal (`1,234.56`) for all ledgers** — Prevents existing ledgers from flipping formats unexpectedly on upgrade and decouples separator choice from Country. Governs R6. (session-settled: user-approved — chosen over country-derived defaults for new or existing users: avoids silent display changes.)

### Requirements

**Live Amount Input**

- R1. Every amount input in the app — Add Transaction, Transaction Inspector, Transfer sent and received amounts, Account initial balance, and Account reconciliation — formats whole digits with the user's configured thousand separator as the user types while preserving caret position relative to surrounding digits.
- R2. Pressing Backspace or Delete adjacent to an auto-inserted thousand separator removes the neighboring digit rather than leaving the caret stuck on the re-inserted separator.
- R3. Typing accepts only digits, the user's configured decimal separator when the field's currency has a non-zero decimal exponent, and a leading minus sign on signed balance fields (Account initial balance and Account reconciliation).
- R4. Pasting into an amount input strips leading or trailing currency codes and symbols, recognizes common bank-formatted amounts even when they use a different separator convention, and reformats the parsed value using the user's configured separators.
- R5. Submitting or saving any amount input converts the value to exact integer minor units using the currency's ISO 4217 decimal exponent, rejecting fractional digits beyond that exponent and rejecting non-positive amounts on Transaction and Transfer inputs.

**Separator Settings**

- R6. Locale Settings presents two radio-button groups for app-wide number formatting — Thousand separator (`Comma (,)`, `Dot (.)`, `Space ( )`, `Apostrophe (')`, `None`) and Decimal separator (`Dot (.)`, `Comma (,)`) — defaulting to Comma and Dot for both new and existing ledgers.
- R7. Selecting a separator that matches the other group automatically swaps the other separator to prevent collision, and Locale Settings displays a live formatted preview for both a zero-decimal currency and a decimal currency before saving.

**App-Wide Display, Assistant, and Import Consistency**

```mermaid
flowchart TB
  S["Locale Settings: Thousand & Decimal Separators"]
  S --> I["All Amount Inputs (Transactions, Transfers, Accounts, Reconcile)"]
  S --> D["Ledger, Dashboard Cards & Account Views"]
  S --> C["Dashboard Charts (Tooltips & Compact Ticks)"]
  S --> A["Assistant (UI Preview Cards & Backend Tool Output)"]
  S --> M["Manual Import (Formatted Strings + Plain JSON Numbers)"]
```

- R8. All UI currency displays across the ledger, dashboard summary cards, accounts, and reconciliation views format amounts using the user's configured thousand and decimal separators without altering currency codes or symbols.
- R9. Dashboard chart tooltips and compact axis ticks use the user's configured thousand and decimal separators.
- R10. Both the Assistant's UI tool preview cards and its backend-formatted tool output format currency amounts using the user's configured separators and each currency's actual decimal exponent.
- R11. Manual Import parses formatted amount strings using the user's configured separators while continuing to accept plain unformatted JSON numbers and common currency-prefixed strings.

### Key Flows

- F1. Editing an existing formatted amount
  - **Trigger:** User opens a transaction, transfer, account, or reconciliation form containing an existing amount (for example, `30,000` in IDR).
  - **Steps:** User places the caret anywhere in the amount and types or deletes digits; the input immediately regroups digits using the configured thousand separator and keeps the caret anchored to the edited digit position; on save, the input converts cleanly to exact integer minor units.
  - **Outcome:** Adding `0` to `30,000` produces `300,000` immediately and saves `300000` with no manual separator cleanup.
  - **Covered by:** R1, R2, R3, R5

- F2. Updating separator preferences in Settings
  - **Trigger:** User opens Settings -> Locale and selects a new Thousand separator or Decimal separator radio option.
  - **Steps:** If the new choice matches the other separator, the other group automatically swaps to avoid collision; the live preview updates immediately for both whole-number and decimal currencies; user saves Locale settings.
  - **Outcome:** All amount inputs, ledger displays, dashboard charts, assistant outputs, and manual import parsing reflect the saved separators.
  - **Covered by:** R6, R7, R8, R9, R10, R11

### Acceptance Examples

- AE1. Adding a digit to a formatted IDR amount
  - **Covers:** R1, R5
  - **Given:** Thousand separator is `,`, Decimal separator is `.`, and a transaction in IDR has amount `30,000`.
  - **When:** The user places the caret at the end and types `0`, then saves.
  - **Then:** The input immediately displays `300,000` with the caret at the end, and the saved amount is `300000` minor units.

- AE2. Backspacing adjacent to an auto-inserted thousand separator
  - **Covers:** R1, R2
  - **Given:** An IDR amount input displays `30,000` and the caret sits immediately after `,`.
  - **When:** The user presses Backspace.
  - **Then:** The `0` before the comma is deleted, leaving `3,000` with the caret positioned after `3`.

- AE3. Currency decimal and sign enforcement while typing
  - **Covers:** R3, R5
  - **Given:** Thousand separator is `,` and Decimal separator is `.`.
  - **When:** The user types `.` or `-` in an IDR Transaction input, types `.50` in a USD Transaction input, and types `-500000` in an IDR Account initial balance input.
  - **Then:** The IDR Transaction input ignores `.` and `-`; the USD Transaction input displays fractional `.50`; the Account initial balance input displays `-500,000`.

- AE4. Smart paste from a bank email using a different convention
  - **Covers:** R4, R5
  - **Given:** Thousand separator is `,` and Decimal separator is `.`.
  - **When:** The user pastes `Rp 30.000` or `IDR 24,500.00` into an IDR amount input.
  - **Then:** The input normalizes and displays `30,000` or `24,500`, respectively.

- AE5. Auto-swap collision prevention and live preview in Locale Settings
  - **Covers:** R6, R7
  - **Given:** Locale Settings currently has Thousand separator = `Comma (,)` and Decimal separator = `Dot (.)`.
  - **When:** The user selects the `Dot (.)` radio option for Thousand separator, and later selects `Space ( )`.
  - **Then:** Selecting `Dot (.)` automatically switches Decimal separator to `Comma (,)` and updates the live preview to `IDR 10.000` and `$10.000,50`; selecting `Space ( )` updates the preview to `IDR 10 000` and `$10 000,50`.

- AE6. App-wide propagation with space thousand separator
  - **Covers:** R8, R9, R10, R11
  - **Given:** The user saves Thousand separator = `Space ( )` and Decimal separator = `Dot (.)`.
  - **When:** The user views the transaction ledger, dashboard charts, Assistant responses/preview cards, and imports JSON containing `"10 000"` and `10000`.
  - **Then:** Ledger rows, chart tooltips, and Assistant outputs display `10 000` (with `.` for fractional values and compact ticks), and Manual Import parses both `"10 000"` and `10000` as `10000`.

### Scope Boundaries

- Free-form arbitrary custom separator characters (excluded in favor of expanded presets).
- Currency symbol overrides, symbol placement or spacing customization, and non-3-digit grouping patterns (such as Indian `1,00,000`).
- Per-account or per-currency separator overrides (single app-wide separator preference only).
- Changes to how minor units are stored in SQLite (internal money storage remains exact integer minor units).
- Adding amount-range filter UI controls to the transactions filter bar.
- Separate settings endpoint or client-side persistence store (reuses existing `app_settings` and `/api/settings?view=locale`).

### Sources / Research

- `lib/format.ts` — Current `formatMinorCurrency` / `formatMinorCompact` (`en-US` hardcoded), `groupAmountInput`, and `normalizeDecimalAmountString` / `parseDecimalToMinorClient` where `"30,0000"` falls back to `"30.0000"` and strips `.0000` for zero-decimal currencies.
- `internal/money/currency-exponents.json` and `internal/money/currency.go` — Shared ISO 4217 decimal exponents (`IDR: 0`, `DEFAULT: 2`, etc.).
- `components/transactions/add-transaction-dialog.tsx`, `components/transactions/transaction-inspector-details-form.tsx`, and `lib/transaction-draft.ts` — Existing blur-only amount formatting on transaction forms.
- `components/transfer/transfer-fields.tsx`, `components/accounts/account-details-tab.tsx`, `components/accounts/reconcile-account-fields.tsx`, `lib/account-form.ts`, and `components/accounts/reconcile-account-helpers.ts` — Ungrouped amount inputs, including signed balance support for Account initial balance and Reconciliation.
- `components/settings/locale-settings-tab.tsx`, `internal/db/models.go`, `internal/domain/settings.go`, and `app/api/settings/route.go` — Existing Locale settings persistence and API (`country_code`, `timezone`, `currency`).
- `components/assistant/tool-preview-card.tsx`, `internal/domain/assistant_tools.go`, `components/dashboard/dashboard-charts.tsx`, and `lib/manual-import.ts` — Hardcoded assistant formatting, chart formatting, and manual import amount parsing.
- `docs/solutions/workflow-issues/fallow-estimated-crap-flags-cc5-without-coverage.md` — Keep new TS/React functions at `CC <= 4` so `bun run lint` passes Fallow estimated-CRAP checks.
- `docs/solutions/database-issues/sqlite-table-rebuild-begin-immediate-goroutes.md` — Up-only migration rules (no `BEGIN`/`COMMIT`/`PRAGMA foreign_keys` inside `.up.sql`, file-backed `t.TempDir()` upgrade tests).
- `docs/solutions/design-patterns/reuse-shadcn-controls-in-feature-forms.md` and `docs/solutions/design-patterns/assign-cross-route-components-to-domain-owners.md` — Generic shared controls over `components/ui/`, form validation owned by callers, shadcn primitives over native controls.
- `docs/solutions/workflow-issues/nextjs-goroutes-bracket-dirs-break-go-test-and-vet.md` — Scoped Go test/vet commands for Next.js `goRoutes` bracket directories.
- `docs/solutions/logic-errors/go-loadlocation-local-pseudo-timezone-breaks-js-intl.md` — Strict Go-side allowlist validation before settings cross into JS formatting.

---

## Planning Contract

**Product Contract preservation:** Product Contract unchanged.

### Key Technical Decisions

- KTD1. **Additive `app_settings` columns with SQLite `CHECK` allowlists and Go collision validation** — Use `ALTER TABLE app_settings ADD COLUMN` in `000006_number_separators.up.sql` with defaults `,` and `.` plus per-column `CHECK` allowlists, and enforce `thousand_separator != decimal_separator` plus preset validation in Go `UpdateLocaleSettings` (avoiding a `STRICT` table rebuild while guaranteeing invalid pairs never persist). Advances R6, R7.
- KTD2. **Dedicated `lib/number-format.ts` module with small pure helpers (`CC <= 4`)** — Keep `lib/format.ts` (445 lines) under Fallow's 500-line limit and keep every new helper at cyclomatic complexity `<= 4` by isolating separator types, `Intl.NumberFormat.formatToParts` part-replacement, live-grouping/caret-offset math, and smart paste parsing in `lib/number-format.ts`. Advances R1–R5, R8–R9, R11.
- KTD3. **Shared `useNumberFormat()` hook backed by `localeQuery()`** — Subscribe to `["settings", "locale"]` (falling back to `{ thousandSeparator: ",", decimalSeparator: "." }` while loading) so all 19+ display/chart/assistant components and 6 amount inputs read live settings across every route (including `/` and `/assistant`, which do not fetch `localeQuery()` today) without prop drilling. Advances R1, R6, R8, R9, R10.
- KTD4. **Single generic `components/amount-input.tsx` control built on `components/ui/input.tsx`** — Centralize live grouping, significant-character caret restoration via `useLayoutEffect`, collapsed-selection Backspace/Delete separator skipping, strict typing, and smart paste in one controlled component while leaving draft state, positivity rules, and submit validation in each caller form. Advances R1–R5.
- KTD5. **Preserve typed digits on mid-form currency switch and catch invalid Manual Import strings per row** — Avoid silently truncating non-zero fractional digits when a form changes from a decimal currency to a zero-decimal currency (letting submit validation report the excess decimals), and wrap `parseImportAmount` in error handling so invalid strings surface as per-row errors while plain JSON numbers always parse with dot-decimal. Advances R5, R11.
- KTD6. **Base UI `components/ui/radio-group.tsx` primitive for Locale Settings** — Add shadcn `radio-group` (`base-maia` / `@base-ui/react/radio-group`) for accessible radio controls with atomic `thousandDraft` and `decimalDraft` updates on collision auto-swap. Advances R6, R7.
- KTD7. **Per-tool-call number-format lookup with `WriteString` in Go assistant formatting** — Add `getNumberFormatConfig(gdb)` in `internal/domain/` so assistant tools load separators once per execution without altering the 11 existing `getLocaleConfig` callers, and switch `formatMinorAmount` from `WriteByte` to `WriteString` so `None` (`""`) grouping works cleanly. Advances R10.

### High-Level Technical Design

**Settings Persistence and App-Wide Propagation**

```mermaid
flowchart TB
  DB["SQLite app_settings (thousand_separator, decimal_separator)"]
  DB --> GO_SET["Go UpdateLocaleSettings & AppLocaleView"]
  DB --> GO_ASST["Go assistant_tools.go (getNumberFormatConfig -> formatMinorAmount)"]
  GO_SET --> API["GET/PATCH /api/settings"]
  API --> HOOK["hooks/use-number-format.ts (localeQuery)"]
  HOOK --> FMT["lib/number-format.ts & lib/format.ts (formatToParts replacement)"]
  HOOK --> INPUT["components/amount-input.tsx (live grouping + smart paste)"]
  HOOK --> IMPORT["components/import/manual-import-view.tsx -> lib/manual-import.ts"]
  FMT --> DISPLAY["Ledger, Dashboard, Charts, Accounts, Reconcile, Assistant Preview"]
```

**Live-Grouping & Caret-Preservation Pipeline (`AmountInput`)**

```mermaid
flowchart TB
  EV["Input Event (onChange / onKeyDown / onPaste)"]
  EV -->|"Collapsed Backspace/Delete next to thousand sep"| SKIP["Remove adjacent digit before regrouping"]
  EV -->|"onPaste"| PASTE["Strip currency prefix/suffix + smart-parse bank format + normalize NBSP/curly quotes"]
  EV -->|"onChange"| SAN["Count significant chars before caret + filter by currency exponent & allowNegative"]
  SKIP --> GROUP["Regroup whole digits with thousandSeparator + preserve decimal part"]
  PASTE --> GROUP
  SAN --> GROUP
  GROUP --> CARET["Map significant-char index to new formatted string index"]
  CARET --> EFFECT["Restore selectionStart/End in useLayoutEffect"]
```

### System-Wide Impact & Risks

- **Migration version test:** `internal/db/db_test.go` asserts `schema_migrations` version `5`; adding `000006_number_separators.up.sql` requires updating that assertion to `6` and adding a file-backed `t.TempDir()` upgrade test verifying existing rows receive `,` and `.` defaults.
- **Fallow audit limits:** `lib/format.ts` is 445 lines and `components/import/manual-import-view.tsx` is 494 lines against `.fallowrc.json`'s 500-line cap; every new TS helper must stay at `CC <= 4` to pass estimated-CRAP checks without `fallow-ignore` comments.
- **Late-resolving `localeQuery()` on mounted forms:** If a form mounts before `localeQuery()` resolves and initializes its amount with default `,`/`.`, untouched amount values should re-format once the saved separators arrive without overwriting dirty user edits.
- **Client-side positivity enforcement:** `parseDecimalToMinorClient` currently accepts `0` and negative values; Transaction and Transfer submission paths must enforce positive amounts (`> 0`) consistently with backend validation (`R5`), while Account initial balance and Reconciliation keep signed balances (`R3`).
- **Retired blur formatter cleanup:** Replacing `groupAmountInput` and the `format_amount` reducer action in `lib/transaction-draft.ts` / `hooks/use-transaction-draft.ts` must leave no unused exports or dead code flagged by Fallow.

### Sequencing

All six units land in a single PR in dependency order: `U1` (DB + Go settings API + generated TS types) -> `U2` (pure TS formatting/parsing/live-editing engine) -> `U3` (global hook + all UI display/chart/assistant preview surfaces), `U4` (shared `AmountInput` + all 5 form surfaces), `U5` (Locale Settings radio controls + live preview), and `U6` (Go assistant formatting + Manual Import). `U3`, `U5`, and `U6` can be implemented in any order once `U1` and `U2` are complete; `U4` proceeds once `U2` and `U3` are complete.

---

## Implementation Units

### U1. Persist and validate separator settings in SQLite and Go API

- **Goal:** Store `thousand_separator` and `decimal_separator` on `app_settings` with defaults `,` and `.`, validate allowed presets and non-collision in Go, expose them on the locale settings API, and regenerate TS types.
- **Requirements:** R6, R7 (also enables R8–R11).
- **Dependencies:** None.
- **Files:**
  - Create: `internal/db/migrations/000006_number_separators.up.sql`
  - Modify: `internal/db/models.go`, `internal/db/db_test.go`, `internal/domain/settings.go`, `internal/domain/settings_test.go`, `app/api/settings/route.go`, `cmd/gen-ts-types/main.go`, `lib/api/types.generated.ts`, `lib/api/settings.ts`
  - Test seam: `internal/db/db_test.go` (catches migration SQL syntax, `STRICT` defaults, and upgrade from v5 on disk; misses HTTP serialization) and `internal/domain/settings_test.go` (catches allowlist validation, collision rejection, and `currencyLocked` independence; misses UI binding).
- **Approach:**
  1. Add `000006_number_separators.up.sql` using `ALTER TABLE app_settings ADD COLUMN` for `thousand_separator` (default `','`, `CHECK` in `',', '.', ' ', '''', ''`) and `decimal_separator` (default `'.'`, `CHECK` in `'.', ','`) with no `BEGIN`/`COMMIT`/`PRAGMA` statements per KTD1.
  2. Mirror both columns on `db.AppSetting` and expose `thousand_separator` and `decimal_separator` on `domain.AppLocaleView` (inherited by `SavedSettingsView` and `AppSettingsView`).
  3. Extend `UpdateLocaleInput`, `UpdateLocaleSettings`, and `PATCH /api/settings` (`section: "locale"`) so separator fields are validated against the preset allowlists and `thousand_separator != decimal_separator`, remain editable even when `currencyLocked` is true, and default to current DB values when omitted by partial callers.
  4. Register union type overrides in `cmd/gen-ts-types/main.go`, regenerate `lib/api/types.generated.ts`, and extend `updateLocaleSettingsApi` in `lib/api/settings.ts`.
- **Patterns to follow:** Existing `internal/db/migrations/000005_indexes_seeds.up.sql`, `internal/domain/settings.go` (`UpdateLocaleSettings` transaction & validation), `app/api/settings/route.go` (`PATCH` locale dispatch).
- **Test scenarios:**
  - Fresh DB migration creates `app_settings` row 1 with `thousand_separator = ','` and `decimal_separator = '.'` and `schema_migrations` version `6`.
  - File-backed `t.TempDir()` upgrade test migrating an existing v5 DB to v6 preserves existing locale rows and populates `,` / `.` defaults; reopening is idempotent.
  - `UpdateLocaleSettings` accepts all valid preset pairs including Space (`" "`) + Dot (`"."`), Apostrophe (`"'"`) + Comma (`","`), and None (`""`) + Dot (`"."`), including when `currencyLocked` is true.
  - `UpdateLocaleSettings` rejects unsupported characters (e.g. `"_"`, `"-"`, `"a"`) and colliding pairs (`"."` + `"."`, `","` + `","`).
  - Partial `UpdateLocaleSettings` omitting separator fields preserves existing saved separators.
- **Verification:** `go test -count=1 ./internal/db/... ./internal/domain/... ./cmd/...`, per-file `go vet` on `app/api/settings/route.go`, and `bun run check:types` all pass.

### U2. Build pure number-formatting, parsing, and live-editing utilities

- **Goal:** Implement pure, low-complexity (`CC <= 4`) formatting, parsing, smart paste, and live-grouping/caret-offset functions in `lib/number-format.ts` and wire `lib/format.ts` to delegate to them.
- **Requirements:** R1, R2, R3, R4, R5, R8, R9, R11 (also covers AE1–AE4).
- **Dependencies:** U1.
- **Files:**
  - Create: `lib/number-format.ts`, `lib/number-format.test.ts`
  - Modify: `lib/format.ts`, `lib/format.test.ts`
  - Test seam: `lib/number-format.test.ts` and `lib/format.test.ts` (catches all formatting, live-editing, caret mapping, smart paste, and minor-unit math deterministically; misses DOM `selectionStart` timing, covered in U4).
- **Approach:**
  1. Define `NumberFormatConfig` (`thousandSeparator`, `decimalSeparator`), `DEFAULT_NUMBER_FORMAT` (`,` / `.`), and preset option metadata in `lib/number-format.ts` per KTD2.
  2. Implement `formatCurrencyParts` and `formatCompactParts` using `Intl.NumberFormat("en-US", ...).formatToParts()` to replace `"group"` with `thousandSeparator` and `"decimal"` with `decimalSeparator` while keeping currency codes/symbols and compact suffixes (`K`, `M`, `B`) untouched.
  3. Implement pure live-editing helpers: `formatLiveAmountEdit(rawValue, rawCaret, options)` (sanitizes input per `exponent` and `allowNegative`, auto-prefixes `0` before a leading decimal separator, normalizes `-0`, regroups whole digits, and returns `{ value, caret }` by significant-character offset), `applySeparatorAwareDelete(value, caret, direction, thousandSeparator)` (for collapsed-selection Backspace/Delete adjacent to a thousand separator per R2), and `parseSmartPastedAmount(pasted, currency, options)` (strips currency prefixes/suffixes, handles `-Rp 30.000` and `Rp -30.000`, strips a leading minus sign when `allowNegative` is false so bank debits paste cleanly into positive expense fields, normalizes NBSP `\u00A0` and curly apostrophes `\u2019`, disambiguates 3-digit groups by currency exponent, returns `null` when non-numeric so callers preserve the existing value unchanged, and formats into the user's configured separators).
  4. Implement `parseFormattedAmountToMinor(raw, currency, config, options)` (interpreting the user's configured separators unambiguously so `"30,0000"` under `,`/`.` parses as `300000`, never `30`; enforcing `exponent` and optional `requirePositive`) and `minorToFormattedInput(amountMinor, currency, config)`.
  5. Update only the display formatters (`formatMinorCurrency`, `formatMinorCompact`, `formatSignedMinor`, `formatTransactionAmount`) in `lib/format.ts` to accept an optional `config = DEFAULT_NUMBER_FORMAT` and delegate to `lib/number-format.ts`. Retire `groupAmountInput`, `parseDecimalToMinorClient`, `minorToDecimalInput`, and `normalizeDecimalAmountString` from `lib/format.ts` once U4 and U6 migrate their remaining callers to `parseFormattedAmountToMinor` and `minorToFormattedInput` (moving their unit coverage into `lib/number-format.test.ts`).
- **Patterns to follow:** `lib/format.ts` (`getCurrencyExponent`, `currencyFormatterCache`), `lib/format.test.ts` (`bun:test` structure).
- **Test scenarios:**
  - Covers AE1. `formatLiveAmountEdit("30,0000", 7, { exponent: 0, config: { thousandSeparator: ",", decimalSeparator: "." } })` returns `{ value: "300,000", caret: 7 }`, and `parseFormattedAmountToMinor("300,000", "IDR", defaultConfig)` returns `300000`.
  - Covers AE2. `applySeparatorAwareDelete("30,000", 3, "backward", ",")` removes the `0` before `,` and returns `{ value: "3,000", caret: 1 }`; forward Delete at caret `2` removes the digit after `,`.
  - Covers AE3. Zero-decimal currency (`IDR`) drops typed decimal separator; decimal currency (`USD`) accepts one decimal separator, auto-prefixes `.5` to `0.5`, ignores a second decimal separator, and caps/validates fractional digits; `allowNegative: false` drops `-` while `allowNegative: true` preserves leading `-` (`-500,000`).
  - Covers AE4. `parseSmartPastedAmount` converts `"Rp 30.000"`, `"IDR 24,500.00"`, `"-Rp 30.000"`, `"Rp -30.000"`, `"10\u00A0000"`, and `"10\u2019000.50"` accurately across `,`/`.`, `.`/`,`, and ` `/`.` configs.
  - `formatMinorCurrency` and `formatMinorCompact` format IDR, USD, and negative values across all 5 thousand separators (including `""` None) and both decimal separators without altering currency symbols or compact suffixes.
  - `parseFormattedAmountToMinor` throws on fractional digits exceeding currency exponent, throws on `<= 0` when `requirePositive: true`, and handles `None` (`""`) thousand separator cleanly.
- **Verification:** `bun test lib/number-format.test.ts lib/format.test.ts` and `bun run lint` pass with every new function at `CC <= 4` and `lib/format.ts` under 500 lines.

### U3. Add global `useNumberFormat` hook and update all UI display & chart surfaces

- **Goal:** Provide the active separator config to every route via `useNumberFormat()` and pass it to every UI currency display, chart tooltip/tick, and assistant tool preview card.
- **Requirements:** R8, R9, R10 (also covers AE6 UI surfaces).
- **Dependencies:** U1, U2.
- **Files:**
  - Create: `hooks/use-number-format.ts`
  - Modify: `components/transactions/transaction-row.tsx`, `components/transactions/transaction-inspector-sections.tsx`, `components/transactions/duplicate-transaction-picker.tsx`, `components/transactions/manual-merge-combine-body.tsx`, `components/transactions/skipped-transactions-list.tsx`, `components/transfer/transfer-match-picker.tsx`, `components/dashboard/monthly-summary.tsx`, `components/dashboard/breakdown-panels.tsx`, `components/dashboard/daily-average-strip.tsx`, `components/dashboard/dashboard-charts.tsx`, `components/accounts/account-card.tsx`, `components/accounts/account-billing-drawer.tsx`, `components/accounts/accounts-view-sections.tsx`, `components/accounts/merge-account-dialog.tsx`, `components/accounts/reconcile-account-fields.tsx`, `components/import/import-preview-row.tsx`, `components/import/import-preview-step.tsx`, `components/settings/ignored-emails-section.tsx`, `components/assistant/tool-preview-card.tsx`
  - Test seam: `components/dashboard/breakdown-panels.test.ts`, `components/dashboard/daily-average-strip.test.ts` (catches formatter plumbing and prop defaults; misses live React Query cache invalidation across routes, verified via manual smoke check in Verification Contract).
- **Approach:**
  1. Create `hooks/use-number-format.ts` reading `useQuery(localeQuery())` and returning a memoized `NumberFormatConfig` defaulting to `DEFAULT_NUMBER_FORMAT` while loading, per KTD3.
  2. Call `useNumberFormat()` in each listed display/chart component (or pass from its parent view where already subscribed) and pass `numberFormat` into `formatMinorCurrency`, `formatMinorCompact`, `formatSignedMinor`, and `formatTransactionAmount`.
  3. Replace the hardcoded `(row.amountMinor / 100).toFixed(2)` in `components/assistant/tool-preview-card.tsx` with `formatMinorCurrency(row.amountMinor, row.currency, numberFormat)` so both currency exponent and user separators apply (R10).
- **Patterns to follow:** `lib/api/settings.ts` (`localeQuery`), `components/transactions/transactions-view.tsx` (`useQuery(localeQuery())`).
- **Test scenarios:**
  - Covers AE6 (UI). Helper/component tests for dashboard breakdown and daily-average formatting verify non-default separators (e.g., Space + Dot and Dot + Comma) render in formatted totals and compact ticks.
  - Assistant preview card formatting formats zero-decimal IDR (`30000` -> `IDR 30 000`) and 2-decimal USD (`1000050` -> `$10 000.50`) using the active separators rather than dividing by 100.
  - Before `localeQuery()` resolves, `useNumberFormat()` returns `,` / `.` without throwing or producing `undefined` separators.
- **Verification:** `bun test`, `bun run typecheck`, and `bun run lint` pass with no unused imports or prop-drilling regressions.

### U4. Build shared `AmountInput` component and adopt across all 5 form surfaces

- **Goal:** Replace blur-only and raw text amount inputs across Transactions, Transfers, Account initial balance, and Account reconciliation with one shared live-grouping `AmountInput` control.
- **Requirements:** R1, R2, R3, R4, R5 (also covers F1, AE1–AE4).
- **Dependencies:** U2, U3.
- **Files:**
  - Create: `components/amount-input.tsx`
  - Modify: `components/transactions/transaction-form.tsx`, `components/transactions/add-transaction-dialog.tsx`, `components/transactions/transaction-inspector-details-form.tsx`, `lib/transaction-draft.ts`, `lib/transaction-draft-types.ts`, `lib/transaction-draft.test.ts`, `hooks/use-transaction-draft.ts`, `hooks/use-transaction-inspector.ts`, `components/transfer/transfer-form-dialog.tsx`, `components/transfer/transfer-fields.tsx`, `components/transfer/transfer-draft.ts`, `components/transfer/transfer-draft.test.ts`, `components/accounts/account-form-dialog.tsx`, `components/accounts/account-details-tab.tsx`, `lib/account-form.ts`, `lib/account-form.test.ts`, `components/accounts/reconcile-account-dialog.tsx`, `components/accounts/reconcile-account-fields.tsx`, `components/accounts/reconcile-account-helpers.ts`, `lib/format.ts` (retire `groupAmountInput`, `parseDecimalToMinorClient`, `minorToDecimalInput`, `normalizeDecimalAmountString` once unreferenced)
  - Test seam: `lib/transaction-draft.test.ts`, `lib/account-form.test.ts`, `components/transfer/transfer-draft.test.ts` (catches draft initialization, currency switching, signed vs positive submit validation, and non-default separator round-trips; misses real browser caret restoration, verified via manual smoke check).
- **Approach:**
  1. Build `components/amount-input.tsx` on top of `components/ui/input.tsx` (`type="text"`, `inputMode="decimal"`, `tabular-nums`) reading `useNumberFormat()` and delegating all string/caret logic to `lib/number-format.ts` per KTD4: restore caret via `useLayoutEffect` when a pending caret ref is set, handle collapsed-selection Backspace/Delete adjacent to `thousandSeparator` in `onKeyDown`, handle `onPaste` by splicing plain digits into partial selections via `formatLiveAmountEdit` while using `parseSmartPastedAmount` for full-field or currency-prefixed pastes (preserving the current value unchanged when `parseSmartPastedAmount` returns `null`), and never silently truncate non-zero decimals when `currency` changes mid-form per KTD5.
  2. Wire `AmountInput` into `TransactionAmountField` (`components/transactions/transaction-form.tsx`, covering both Add Transaction and Transaction Inspector), `TransferFields` (sent and received), `AccountDetailsTab` (`allowNegative`), and `ReconcileAccountFields` (`allowNegative`).
  3. Require `numberFormat` as a non-optional parameter on form draft initializers, preview helpers, and submit parsers (`createInspectorDraft`, `transfer-draft.ts`, `account-form.ts`, `reconcile-account-helpers.ts`), wire `useNumberFormat()` in their parent state owners (`add-transaction-dialog.tsx`, `hooks/use-transaction-inspector.ts`, `transfer-form-dialog.tsx`, `account-form-dialog.tsx`, `reconcile-account-dialog.tsx`), and enforce `requirePositive: true` on Transaction and Transfer forms (R5) while keeping Account initial balance and Reconciliation signed (R3).
  4. In those parent state owners, re-format untouched form amount values if `localeQuery()` resolves after mount without overwriting dirty user input, and remove now-unused blur-only `groupAmountInput` / `format_amount` draft plumbing from `lib/transaction-draft.ts`, `lib/transaction-draft-types.ts`, `hooks/use-transaction-draft.ts`, and `hooks/use-transaction-inspector.ts` so Fallow reports zero dead code.
- **Patterns to follow:** `components/date-picker.tsx` and `components/debounced-search-input.tsx` (generic shared inputs in `components/`), `docs/solutions/design-patterns/reuse-shadcn-controls-in-feature-forms.md`.
- **Test scenarios:**
  - Covers F1 / AE1. Transaction draft initialized from `30000` IDR under `,`/`.` formats as `"30,000"`, accepts live-edited `"300,000"`, and resolves `amount_minor: 300000`.
  - Covers AE3. Transaction and Transfer submission helpers reject `0` and negative amounts (`-100`), while Account initial balance and Reconciliation helpers accept `-500,000` (and `"-500 000"` under Space separator) as `-500000`.
  - Switching currency mid-form from USD (`"12.50"`) to IDR keeps `"12.50"` in draft and returns a validation error on submit rather than truncating `.50` (KTD5).
  - Account initial balance editing allows empty string (`""` -> `null`) without throwing.
  - Reconciliation live adjustment preview parses formatted signed input cleanly under non-default separators (e.g., `"-1.250.000"` under `.`/`,`).
- **Verification:** `bun test`, `bun run typecheck`, and `bun run lint` pass with zero dead-code or complexity warnings.

### U5. Add preset radio-button separator controls and live preview to Locale Settings

- **Goal:** Add accessible shadcn `RadioGroup` controls for Thousand separator and Decimal separator in `LocaleSettingsTab` with atomic collision auto-swap and a live formatted preview.
- **Requirements:** R6, R7 (also covers F2, AE5).
- **Dependencies:** U1, U2.
- **Files:**
  - Create: `components/ui/radio-group.tsx` (added via shadcn `base-maia` / `@base-ui/react/radio-group`)
  - Modify: `components/settings/locale-settings-tab.tsx`
  - Test seam: Pure collision/preview helper (in `lib/number-format.ts`, tested in `lib/number-format.test.ts`) catches auto-swap logic and preview rendering across all preset pairs; UI layout and save invalidation verified via build/lint and manual smoke check.
- **Approach:**
  1. Add `components/ui/radio-group.tsx` matching the project's shadcn `base-maia` style and `@base-ui/react` primitives per KTD6.
  2. Add a pure `resolveSeparatorSelection(current, field, nextValue)` helper in `lib/number-format.ts` that returns the updated `{ thousandSeparator, decimalSeparator }` pair with automatic swap when `nextValue` collides with the other separator.
  3. In `LocaleSettingsForm` (`components/settings/locale-settings-tab.tsx`), add two `RadioGroup` fields — **Thousand separator** (`Comma (,)`, `Dot (.)`, `Space ( )`, `Apostrophe (')`, `None`) and **Decimal separator** (`Dot (.)`, `Comma (,)`) — updating both drafts atomically via `resolveSeparatorSelection`, rendering an `aria-live="polite"` preview region showing both a zero-decimal currency (`IDR 10,000`) and a decimal currency (`$10,000.50`) formatted via `formatMinorCurrency` plus a concise status note naming the swapped separator whenever collision auto-swap triggers, and submitting `thousand_separator` and `decimal_separator` on save (remaining editable even when `currencyLocked` is true).
  4. Verify `LOCALE_INVALIDATION_KEYS` invalidates `["settings"]` (which already covers `["settings", "locale"]` and `["settings", "saved"]`).
- **Patterns to follow:** `components/settings/locale-settings-tab.tsx` (`LocaleSettingsForm` draft state and save flow), `components/ui/checkbox.tsx` (Base UI primitive wrapper style).
- **Test scenarios:**
  - Covers F2 / AE5. `resolveSeparatorSelection({ thousandSeparator: ",", decimalSeparator: "." }, "thousand", ".")` swaps decimal to `","`; selecting `" "` leaves decimal unchanged; selecting `","` for decimal while thousand is `","` swaps thousand to `"."`.
  - Live preview helper outputs `IDR 10.000` / `$10.000,50` for `.`/`,`, `IDR 10 000` / `$10 000.50` for ` `/`.`, and `IDR 10000` / `$10000.50` for `""`/`.`.
- **Verification:** `bun test lib/number-format.test.ts`, `bun run typecheck`, `bun run lint`, and `bun run build` pass.

### U6. Propagate separator settings to Go Assistant tools and Manual Import

- **Goal:** Format Go Assistant tool responses using saved separators (including `None` grouping) and parse Manual Import amount strings using saved separators while keeping plain JSON numbers dot-decimal and catching invalid strings per row.
- **Requirements:** R10, R11 (also covers AE6 backend and import).
- **Dependencies:** U1, U2.
- **Files:**
  - Modify: `internal/domain/settings.go`, `internal/domain/assistant_tools.go`, `internal/domain/assistant_tools_test.go`, `lib/manual-import.ts`, `lib/manual-import.test.ts`, `stores/manual-import-store.ts`, `components/import/manual-import-view.tsx`
  - Test seam: `internal/domain/assistant_tools_test.go` (catches Go formatting with all presets including `""` None and multi-currency exponents) and `lib/manual-import.test.ts` (catches formatted string parsing, dot-decimal JSON numbers, and per-row error catching on invalid strings).
- **Approach:**
  1. Add `getNumberFormatConfig(gdb)` in `internal/domain/settings.go` returning `(thousandSep, decimalSep)` with `,`/`.` fallback per KTD7.
  2. Update `formatMinorAmount` and `formatAssistantTotals` in `internal/domain/assistant_tools.go` to accept `(thousandSep, decimalSep)` and use `WriteString(thousandSep)` / `WriteString(decimalSep)` so `""` (None) works cleanly; load the config once at the start of each `execute*` tool that formats amounts.
  3. Extend `ManualImportParseContext` in `lib/manual-import.ts` (and `stores/manual-import-store.ts` / `components/import/manual-import-view.tsx`, keeping `manual-import-view.tsx` under 500 lines) with `numberFormat`.
  4. In `parseImportAmount` (`lib/manual-import.ts`), keep `typeof rawAmount === "number"` parsed with standard dot-decimal regardless of user separators; for string inputs, strip leading/trailing currency codes and symbols and parse strictly with `parseFormattedAmountToMinor(stripped, currency, context.numberFormat, { requirePositive: true })` (no smart-paste fallback, so excess decimals like `"12.345"` for USD never misparse as thousand-grouped integers) inside `try/catch` so invalid strings return `amountMinor: null` and record a per-row validation error per KTD5.
- **Patterns to follow:** `internal/domain/assistant_tools.go` (`formatMinorAmount`), `components/import/manual-import-view.tsx` (`parseOptions` built from `localeQuery()`).
- **Test scenarios:**
  - Covers AE6 (Assistant). `formatMinorAmount(10000, "IDR", " ", ".")` returns `"IDR 10 000"`; `formatMinorAmount(1000050, "USD", ".", ",")` returns `"USD 10.000,50"`; `formatMinorAmount(10000, "IDR", "", ".")` returns `"IDR 10000"`; negative amounts preserve leading `-`.
  - Covers AE6 (Manual Import). Under `Space` / `Dot`, `parseManualImportJson` parses `"10 000"` (IDR), `10000` (JSON number, IDR), `"10 000.50"` (USD), and `10000.5` (JSON number, USD) accurately; under `Dot` / `Comma`, JSON number `12.5` (USD) still parses as `1250` minor units while `"12,50"` also parses as `1250`.
  - Invalid amount string in Manual Import (e.g. `"abc"` or `"12.345"` for USD) does not throw uncaught and produces a per-row validation error.
- **Verification:** `go test -count=1 ./internal/domain/...`, `bun test lib/manual-import.test.ts`, `bun run typecheck`, and `bun run lint` pass.

---

## Verification Contract

| Check | Command | Scope / Gate |
|---|---|---|
| Go unit & migration tests | `go test -count=1 ./internal/... ./cmd/...` | U1, U6 — migrations, `t.TempDir()` upgrade, locale validation, assistant formatting |
| Go API route vet | `find app/api -name 'route.go' \| sort \| xargs -I{} go vet {}` | U1 — validates `goRoutes` handlers without hitting bracket-dir `go vet ./...` failure |
| Generated TS types parity | `bun run check:types` | U1 — ensures `lib/api/types.generated.ts` matches Go structs |
| TS unit tests | `bun test` | U2, U3, U4, U5, U6 — formatting, live grouping, caret/delete, smart paste, drafts, manual import |
| TypeScript typecheck | `bun run typecheck` | All TS/React units |
| ESLint & Fallow audit | `bun run lint` | All TS/React units — enforces `CC <= 4`, `< 500` lines/file, layer boundaries, zero unused exports |
| Full Next.js + `goRoutes` build | `bun run build` | Full-stack compilation gate |
| Manual desktop smoke check | Run app locally (`http://127.0.0.1:3000`) | Verify AE1–AE6 interactively: caret stability in live typing/Backspace/Delete, paste `Rp 30.000`, radio-group auto-swap in Settings -> Locale, and Space/Dot display across Dashboard, Ledger, Accounts, Reconcile, Transfers, Assistant, and Manual Import |

---

## Definition of Done

- All 6 implementation units (`U1`–`U6`) are implemented and trace back to `R1`–`R11`, `F1`–`F2`, and `AE1`–`AE6` with no Product Contract regressions.
- Every automated gate in the Verification Contract passes cleanly with zero new Fallow `fail` findings and no `fallow-ignore` suppressions added.
- Manual desktop smoke check confirms caret preservation, Backspace/Delete across thousand separators, smart bank-format paste, radio-button collision auto-swap, and app-wide separator propagation across all surfaces.
- Abandoned experimental code, dead blur-only formatting helpers (`groupAmountInput`, `format_amount` reducer action if unreferenced), and stray temporary files are removed from the diff.
