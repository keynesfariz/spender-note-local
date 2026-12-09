---
title: "feat: Improve local LLM assistant date awareness, tool schemas, and output formatting"
date: 2026-12-10
type: feat
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
origin: docs/local-llm-assistant-improvements-design.md
---

# Improve Local LLM Assistant Date Awareness, Tool Schemas, and Output Formatting

## Goal Capsule

- **Objective:** Users asking everyday personal-finance questions ("this month", "last cycle", "show Housing transactions", "how can I reduce spending?") get accurate, grounded, human-readable answers on the first turn without being asked for exact dates or internal IDs.
- **Means:** Inject live date/cycle and active category/account context into the assistant system prompt, add server-side period presets and pre-formatted currency outputs to the Go read-only tools, clarify optionality on the TypeScript tool schemas, and guide proactive data-backed summaries (KTD1–KTD5).
- **Authority hierarchy:** `CONCEPTS.md` domain definitions (Spending cycle, Net spending, Transfer) and user-confirmed decisions in `docs/local-llm-assistant-improvements-design.md` govern behavior; this plan governs implementation boundaries.
- **Execution profile:** Single PR, 4 dependency-ordered implementation units (`U1` → `U4`), verified with deterministic Go and TypeScript tests on synthetic fixtures.
- **Stop conditions:** Do not introduce write/mutation tools, UI redesign, or personal ledger data in docs or test fixtures.
- **Owner:** Implementing agent (`ce-work`) completes all units, runs verification gates, and ships the PR.

---

## Product Contract

### Summary

Upgrade Spender Note's read-only local LLM assistant across its system prompt, TypeScript tool definitions, and Go tool handlers so smaller local models resolve relative dates and Spending cycles automatically, scope spending-driver and category-usage analytics to requested periods, query transactions using optional human-readable filters, return pre-formatted currency strings without internal schema jargon, and answer open-ended spending questions proactively with data.

### Problem Frame

Real usage of the local LLM assistant exposed five recurring failure modes that make it frustrating for everyday questions. First, the system prompt only passes an IANA timezone string without today's date or Spending cycle boundaries, forcing the model to ask users for exact `YYYY-MM-DD` dates. Second, `spending_drivers` and `category_and_tag_usage` accept no date filters and always aggregate all-time data, causing the model to present all-time shares as if they were the current month. Third, `query_transactions` exposes 12 unannotated properties with no `required: []` declaration, causing smaller local models to treat optional filters (including internal `accountId` UUIDs) as mandatory and refuse queries. Fourth, Go tool payloads return raw `*_minor` integers under `minor`-suffixed keys, which leak into user-facing replies and risk decimal-place errors across currencies. Fifth, open-ended prompts like "How could I reduce spending?" trigger a boilerplate refusal and menu instead of fetching the user's spending data first.

### Requirements

- R1. Resolve relative dates and Spending cycles automatically by injecting today's date and resolved `current_cycle`, `last_cycle`, `this_month`, and `last_month` boundaries in the system prompt, and accepting optional named period presets (`current_cycle`, `last_cycle`, `this_month`, `last_month`) in date-taking tools.
- R2. Support optional date-range and period preset filtering on `spending_drivers` and `category_and_tag_usage`, defaulting to all-time only when omitted, and always returning the exact applied period in the tool payload.
- R3. Include exact `days` count and `dailyAverage` (expense, income, net spending) for both periods in `compare_periods` alongside raw totals and category deltas.
- R4. Keep a single `query_transactions` tool with `required: []`, concise per-field optionality descriptions, and a system-prompt rule stating that every filter is optional and omitted unless requested.
- R5. Accept human-readable `account` name (case-insensitive) in the LLM-facing `query_transactions` schema, match `category` and `tag` case-insensitively, preserve existing `accountId` backend support for non-LLM callers, and inject active category and account names into the system prompt.
- R6. Return pre-formatted currency strings (respecting currency decimal places, e.g., 0 decimals for IDR and 2 decimals for USD) under clean semantic keys (`expense`, `income`, `netSpending`, `amount`, `total`, `average`, `netCashflow`) in LLM-facing tool payloads, removing `*_minor` keys from LLM-facing outputs and forbidding internal tool or field names in replies.
- R7. Instruct the assistant to proactively fetch current-cycle spending drivers on open-ended spending-reduction prompts and present data-backed observations with a brief one-line framing that it is a data summary rather than formal financial advice.
- R8. Verify all behavior with deterministic Go and TypeScript unit/integration tests using synthetic fixtures only, with zero personal data in plans, docs, or tests.

### Scope Boundaries

- **In scope:** Go assistant tool handlers and tests (`internal/domain/assistant_tools.go`, `internal/domain/assistant_tools_test.go`), TypeScript tool definitions (`lib/assistant/tools.ts`), system prompt builder and chat route context loading (`lib/assistant/chat-helpers.ts`, `app/api/assistant/chat/route.ts`), and synthetic-fixture tests.
- **Out of scope (non-goals):**
  - Assistant UI/component changes or streaming protocol changes.
  - Write/mutation tools (creating, editing, or categorizing transactions via chat).
  - Live local-LLM eval script (considered and dropped per user direction in favor of deterministic tests on synthetic fixtures; revisit only if automated cross-model benchmarking becomes a recurring need).
  - Rewriting `docs/local-llm-assistant-improvements-design.md` or keeping `assistant_messages.csv` in the repository (the user will remove `assistant_messages.csv` after implementation).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Server-side period preset resolution with calendar-month fallback** (session-settled: user-approved — chosen over prompt-only date math or a dedicated date-resolver tool: avoids off-by-one errors on small local models without extra tool round-trips). Per `CONCEPTS.md`, Spending cycle is the calendar month in the app's configured IANA timezone; named presets (`current_cycle`, `last_cycle`, `this_month`, `last_month`) resolve in Go using the configured timezone (never `"Local"`), with explicit `from`/`to` taking precedence when both are supplied. Governs R1, R2.
- KTD2. **Pre-formatted currency strings in LLM tool payloads, keeping `AssistantToolArtifact` preview rows compatible** (session-settled: user-approved — chosen over keeping `*_minor` alongside formatted strings or prompt-only formatting: prevents 100x decimal bugs and `minor` jargon leaks). Format minor units in Go using a currency-exponent helper (0 decimals for zero-decimal currencies such as IDR/JPY/KRW, 2 decimals default) and return clean semantic keys in the `data` map returned to the LLM, while leaving `AssistantToolArtifact.PreviewRows` (`amountMinor`) intact for the UI drawer if it consumes `amountMinor`. Governs R6.
- KTD3. **Single `query_transactions` tool with `required: []` and human-readable `account` filter** (session-settled: user-approved — chosen over splitting into two tools or dropping rare filters: preserves full filter power while fixing the schema ambiguity). `ParseAssistantTransactionParams` resolves an optional `account` name case-insensitively against active accounts (and still accepts `accountId` if passed directly); `category` and `tag` matching is case-insensitive. Governs R4, R5.
- KTD4. **Parallel context loading in `app/api/assistant/chat/route.ts`** — Load saved settings, active categories (`/api/categories`), and active accounts (`/api/accounts`) in parallel via `Promise.all` before calling `buildAssistantSystemPrompt`, degrading gracefully to empty lists if category/account fetches fail so chat never breaks. Governs R1, R5.
- KTD5. **Always-on daily averages in `compare_periods`** (session-settled: user-approved — chosen over a `mode` parameter or LLM division: eliminates arithmetic hallucinations on partial-month comparisons). Compute inclusive day counts `(endDate - startDate) + 1` for both periods and emit formatted `dailyAverage` per currency alongside totals and category deltas. Governs R3.

### High-Level Technical Design

```mermaid
flowchart LR
  User["User prompt"] --> ChatRoute["app/api/assistant/chat/route.ts"]
  ChatRoute -->|"Promise.all"| Ctx["Settings (tz) + Categories + Accounts"]
  Ctx --> Prompt["buildAssistantSystemPrompt\n(today, cycle/month dates, names, rules)"]
  Prompt --> LLM["Local LLM (@tanstack/ai)"]
  ToolsTS["lib/assistant/tools.ts\n(required: [], optionality, presets, account name)"] --> LLM
  LLM -->|"tool call"| GoTools["internal/domain/assistant_tools.go"]
  GoTools -->|"resolve preset + format currency"| LLM
  LLM -->|"clean grounded reply"| User
```

### Sequencing

1. `U1` establishes the Go period-preset resolver, currency formatter, and case-insensitive account/category/tag filtering in `query_transactions`.
2. `U2` builds on `U1`'s period resolver and currency formatter to upgrade `compare_periods`, `category_and_tag_usage`, and `spending_drivers`.
3. `U3` updates the TypeScript tool definitions in `lib/assistant/tools.ts` to match the upgraded Go tool contracts.
4. `U4` wires live date/cycle and active category/account context into `buildAssistantSystemPrompt` and `app/api/assistant/chat/route.ts` with proactive non-advice framing.

---

## Implementation Units

### U1. Go period-preset resolver, currency formatting, and human-readable `query_transactions`

- **Goal:** Add server-side period preset resolution, minor-to-display currency formatting, and case-insensitive `account`/`category`/`tag` filtering to `query_transactions`.
- **Requirements:** R1, R4, R5, R6, R8.
- **Dependencies:** None.
- **Files:**
  - Modify: `internal/domain/assistant_tools.go`
  - Test: `internal/domain/assistant_tools_test.go` (unit/integration seam against in-memory SQLite; catches SQL/timezone/formatting bugs, does not test live LLM tool selection)
- **Approach:**
  1. Add a helper that resolves optional `period` (`current_cycle`, `last_cycle`, `this_month`, `last_month`) into inclusive `from`/`to` `YYYY-MM-DD` strings in the configured IANA timezone (explicit `from`/`to` override `period` if supplied; invalid `period` returns a clear error).
  2. Add a currency formatting helper that formats `int64` minor units with thousand separators and currency-appropriate decimals (e.g., `IDR 150,000`, `USD 42.50`) and use it for all LLM-facing `data` fields in `executeQueryTransactions` (`amount`, `expense`, `income`, `netSpending`), omitting `*_minor` keys from the LLM-facing `data` map while keeping `AssistantToolArtifact.PreviewRows` compatible with UI expectations.
  3. Update `ParseAssistantTransactionParams` / `executeQueryTransactions` to accept `period` and human-readable `account` (resolved case-insensitively to matching account ID, preserving `accountId` if passed directly) and ensure `category` and `tag` filter matching is case-insensitive.
  4. Include the applied `period` (`from`, `to`, or `"all_time"`) in the returned `data` map.
- **Patterns to follow:** Existing `inclusiveDateBounds`, `GetDateRangeUtcBounds`, and `getLocaleConfig` in `internal/domain/assistant_tools.go`; never use `"Local"` timezone per `docs/solutions/logic-errors/go-loadlocation-local-pseudo-timezone-breaks-js-intl.md`.
- **Test scenarios:**
  - `query_transactions` with `period: "this_month"` and `category: "housing"` (lowercase) matches synthetic Housing transactions in the current month and returns formatted currency strings with no `*_minor` keys in `data`.
  - `query_transactions` with human-readable `account: "checking"` (case-insensitive) resolves to the matching synthetic account and filters accurately.
  - `query_transactions` with `accountId` still works for existing non-LLM callers.
  - `query_transactions` with an unknown `period` value returns a validation error.
  - Currency formatting formats zero-decimal currencies (`IDR`) without decimals and two-decimal currencies (`USD`) with two decimals, including negative net-spending values.
- **Verification:** `go test ./internal/domain/...` passes with all new synthetic-fixture scenarios green.

### U2. Period-scoped `spending_drivers`, `category_and_tag_usage`, and daily averages in `compare_periods`

- **Goal:** Add optional period/date scoping and formatted currency outputs to `spending_drivers` and `category_and_tag_usage`, and add inclusive day counts and formatted daily averages to `compare_periods`.
- **Requirements:** R1, R2, R3, R6, R8.
- **Dependencies:** U1.
- **Files:**
  - Modify: `internal/domain/assistant_tools.go`
  - Test: `internal/domain/assistant_tools_test.go` (catches SQL date-bound filtering, day-count division, and formatted payload regressions on synthetic fixtures)
- **Approach:**
  1. Update `executeSpendingDrivers` and `executeCategoryAndTagUsage` to accept optional `period`, `from`, and `to` arguments via `U1`'s resolver; when omitted, aggregate all-time and return `period: { label: "all_time" }`, and when provided, filter every SQL query by `occurred_at_utc >= startUtc AND occurred_at_utc < endUtc` and return `period: { from, to }`.
  2. Replace all `*_minor` keys in `executeSpendingDrivers`, `executeCategoryAndTagUsage`, and `executeComparePeriods` LLM-facing `data` maps with formatted currency strings under clean semantic keys (`expense`, `income`, `netSpending`, `total`, `average`, `deltaExpense`, `netCashflow`).
  3. Update `executeComparePeriods` to accept optional `periodA`/`periodB` presets as alternatives to `fromA`/`toA`/`fromB`/`toB`, compute inclusive `days` for both periods, and include formatted `dailyAverage` (`expense`, `income`, `netSpending`) per currency for both periods.
- **Patterns to follow:** Existing CTE and `UNION ALL` queries in `internal/domain/assistant_tools.go`.
- **Test scenarios:**
  - `spending_drivers` with `period: "this_month"` excludes prior-month synthetic transactions and returns `period` bounds plus formatted totals with no `*_minor` keys.
  - `spending_drivers` with empty args aggregates all-time synthetic transactions and reports `all_time` in `period`.
  - `category_and_tag_usage` with `from`/`to` scopes category/tag counts, expense totals, and untagged/uncategorized counts to that date range.
  - `compare_periods` comparing an 8-day partial month against a 30-day prior month returns `days: 8` and `days: 30` and accurate formatted `dailyAverage` values alongside raw totals and category deltas.
  - `compare_periods` with `periodA: "this_month"` and `periodB: "last_month"` resolves both ranges without requiring raw dates.
- **Verification:** `go test ./internal/domain/...` passes with all period-scoping and daily-average scenarios green.

### U3. TypeScript tool schemas (`required: []`, optionality descriptions, presets, `account` name)

- **Goal:** Update `ASSISTANT_TOOL_DEFS` so small local LLMs never treat optional filters as mandatory and can use named period presets and human-readable account names.
- **Requirements:** R1, R2, R3, R4, R5, R8.
- **Dependencies:** U1, U2.
- **Files:**
  - Modify: `lib/assistant/tools.ts`
  - Create: `lib/assistant/tools.test.ts` (unit seam verifying exported tool schemas; catches missing `required: []`, missing preset enums, or accidental `accountId` exposure)
- **Approach:**
  1. On `query_transactions`, set `required: []`, replace `accountId` with `account` (human-readable account name), add optional `period` enum (`current_cycle`, `last_cycle`, `this_month`, `last_month`), and add ultra-short per-property descriptions stating each filter is optional and should be omitted unless requested.
  2. On `spending_drivers` and `category_and_tag_usage`, add optional `period`, `from`, and `to` properties with `required: []` and update descriptions to reflect optional period scoping.
  3. On `compare_periods`, allow either `periodA`/`periodB` presets or `fromA`/`toA`/`fromB`/`toB` date strings (`required: []` with a concise description of both forms) and mention that daily averages are included automatically.
- **Patterns to follow:** Existing `toolDefinition` calls in `lib/assistant/tools.ts` and Vitest/Bun test conventions in `lib/assistant/chat-helpers.test.ts`.
- **Test scenarios:**
  - `query_transactions` schema declares `required: []`, includes `period` preset enum and `account`, and does not expose `accountId`.
  - `spending_drivers` and `category_and_tag_usage` schemas expose optional `period`, `from`, and `to` with `required: []`.
  - `compare_periods` schema exposes `periodA`/`periodB` alongside `fromA`/`toA`/`fromB`/`toB`.
- **Verification:** `bun test lib/assistant/tools.test.ts` passes.

### U4. System prompt date/cycle + active ledger context and proactive non-advice framing

- **Goal:** Inject today's date, resolved cycle/month ranges, active category/account names, optional-filter rules, clean-output rules, and proactive spending-summary guidance into the assistant system prompt.
- **Requirements:** R1, R4, R5, R6, R7, R8.
- **Dependencies:** U3.
- **Files:**
  - Modify: `lib/assistant/chat-helpers.ts`
  - Modify: `lib/assistant/chat-helpers.test.ts` (unit seam verifying deterministic prompt content for a fixed clock/timezone and synthetic category/account lists)
  - Modify: `app/api/assistant/chat/route.ts`
- **Approach:**
  1. Extend `buildAssistantSystemPrompt` to accept a structured context object (timezone, `now` Date defaulting to `new Date()`, active `categories: string[]`, active `accounts: string[]`) and compute today's `YYYY-MM-DD`, `this_month` / `current_cycle`, and `last_month` / `last_cycle` boundaries in the configured IANA timezone.
  2. Add concise, explicit prompt rules: (a) all tool filters are optional — never ask the user for extra filters or account IDs; (b) never mention internal tool names or raw schema/minor-unit field names; (c) on open-ended spending-reduction questions, proactively call `spending_drivers` for `current_cycle` first and present concrete data-backed observations with a brief one-line framing that it is a data summary rather than formal financial advice.
  3. In `app/api/assistant/chat/route.ts`, load `/api/settings?view=saved`, `/api/categories`, and `/api/accounts` in parallel via `Promise.all` (falling back to empty arrays if category or account fetch fails) and pass active names into `buildAssistantSystemPrompt`.
- **Patterns to follow:** Existing `loadAssistantRuntime` in `app/api/assistant/chat/route.ts` and `buildAssistantSystemPrompt` in `lib/assistant/chat-helpers.ts`.
- **Test scenarios:**
  - `buildAssistantSystemPrompt` with a fixed UTC timestamp and `Asia/Jakarta` timezone renders the exact local date, `this_month`/`current_cycle`, and `last_month`/`last_cycle` boundaries (including month-rollover edge case such as January → December of prior year).
  - Prompt includes comma-separated active category and account names when provided, and omits empty lists cleanly.
  - Prompt includes the optional-filter rule, no-internal-jargon rule, and proactive data-summary framing rule.
- **Verification:** `bun test lib/assistant/chat-helpers.test.ts` passes and `bun run lint` / `bunx fallow audit` report no new failures.

---

## Verification Contract

- Go domain tests: `go test ./internal/domain/...`
- TypeScript assistant tests: `bun test lib/assistant/`
- Lint & Fallow quality gate (per `AGENTS.md`): `bun run lint` and `bunx fallow audit --format json --quiet --explain --gate-marker agent`

---

## Definition of Done

- All 4 implementation units (`U1`–`U4`) are implemented and verified.
- All Go and TypeScript tests pass using synthetic fixtures only, with zero personal data in code, tests, or docs.
- `bun run lint` and `bunx fallow audit` pass with no newly introduced `fail` findings.
