---
title: Local LLM Financial Assistant - Plan
type: feat
date: 2026-12-08
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Local LLM Financial Assistant - Plan

## Goal Capsule

- **Objective:** Users can ask plain-language questions about their personal spending, categories, tags, and transactions on their own machine and receive accurate, grounded answers with one-click deep links into the exact filtered transactions behind them.
- **Means:** A dedicated `/assistant` page backed by four curated, read-only Go tools invoked over the OpenAI `tools` / `tool_calls` API, streaming replies over SSE and persisting threads in SQLite (`KTD1`, `KTD2`, `KTD3`).
- **Authority:** this plan's Product Contract (origin design doc removed in slimming sweep; see git history) and `CONCEPTS.md` govern product behavior and domain terms; `Product Contract` owns WHAT, `Planning Contract` owns HOW.
- **Execution profile:** Single pull request (`U1` through `U6` in dependency order).
- **Stop conditions:** Stop and escalate if Next.js `experimental.goRoutes` buffers SSE responses in a way that prevents incremental flushing, or if the local SQLite migration fails `withMigrationLock` serialization.
- **Ownership:** Implementing agent (`ce-work`) executes `U1`–`U6` and runs the Verification Contract before handoff.

---

## Product Contract

### Summary

Add a dedicated `/assistant` page to `spender-note-local` where users ask natural-language questions about their financial ledger using their local LLM. The Go backend answers via four curated, read-only SQLite tools over the OpenAI `tools` API, streams tokens and tool-call status over SSE, persists conversation threads in SQLite as timestamped snapshots with one-click Re-run, and attaches Go-verified `/transactions?...` deep links and compact inline previews that open in a new browser tab.

### Problem Frame

Today the local LLM only runs during email admission and Magic enrichment. Whenever users want to understand their spending — such as finding least-used categories, comparing this month against last month, locating untagged transactions, or identifying ways to cut spending — they have to manually combine filters and compute totals themselves. Extending the local LLM to answer ad-hoc financial questions directly from the local SQLite ledger unlocks that value while preserving strict local-only privacy.

### Key Decisions

- **Dedicated `/assistant` page** `(session-settled: user-directed — chosen over a global slide-over drawer or dashboard panel: user prefers a full-page workspace paired with new-tab deep links)` — Governs R1, R6.
- **Strictly read-only assistant** `(session-settled: user-approved — chosen over confirmable bulk actions or direct edits: eliminates ledger-corruption risk on local models while deep links put users one click from manual edits)` — Governs R4, R7.
- **Persisted SQLite threads with snapshot replies** `(session-settled: user-directed — chosen over ephemeral chat or auto-refreshing old replies: preserves past analyses without silently mutating historical numbers)` — Governs R2, R3.
- **Optional Assistant model override in Settings** `(session-settled: user-approved — chosen over sharing a single model setting: allows a stronger tool-capable model for `/assistant` without slowing down email sync)` — Governs R10.

### Requirements

**Assistant Workspace & Persistence**
- R1. Provide a dedicated `/assistant` route linked from the main navigation in `components/app-shell.tsx`, with an empty state displaying clickable starter prompt chips (least-used categories, month-over-month comparison, untagged transactions, and reducing spending).
- R2. Persist conversation threads and messages in SQLite with create, switch, and delete thread actions.
- R3. Display a creation timestamp on each assistant reply as a historical snapshot, and provide a one-click Re-run action on any user prompt that executes a fresh turn against current data.

**Grounded Read-Only Analysis & Streaming**
- R4. Execute all financial queries through strictly read-only curated Go tools that respect `CONCEPTS.md` rules (excluding Transfers and ignored items from Net spending, honoring the app's configured IANA timezone).
- R5. Stream assistant tokens over SSE and display live tool-call status pills while tools execute.
- R6. Render a compact inline transaction preview (top rows and total count) inside the chat message alongside a verified `/transactions?...` deep link that opens in a new browser tab.
- R7. When a user asks a question outside the curated tool set, respond honestly with what cannot be computed rather than fabricating numbers, and offer the closest filtered `/transactions?...` link when applicable.

**Transactions Deep-Link Parity & Model Settings**
- R8. Sync `/transactions` URL query parameters across all four filter groups: category/tag (`category`, `tag`, `untagged`, `uncategorized`), date range (`from`, `to`), account/type/search (`accountId`, `type`, `search`), and amount/review (`minAmount`, `maxAmount`, `unreviewed`).
- R9. Construct all `/transactions?...` deep links and preview payloads deterministically in Go tool responses rather than relying on the LLM to emit markdown URLs.
- R10. Default `/assistant` to the existing `llm_model` in Settings, and provide an optional **Assistant model** override in Settings using the same local LLM server URL.

### Scope Boundaries

- **Out of scope (non-goals):**
  - Ledger write operations (tagging, recategorizing, merging, or deleting transactions from chat) — considered and excluded to keep v1 risk-free; revisit only if users request confirmable bulk actions after v1 ships.
  - Raw SQL generation or a generic SQLite MCP server — considered and excluded because smaller local models produce invalid SQL and miss Net spending / Transfer rules; revisit only if external clients like Claude Desktop need access.
  - Prompt-based JSON tool-calling fallback for non-tool-tuned models — considered and excluded to avoid maintaining two brittle tool parsers; surface a clear error pointing to the Settings **Assistant model** override instead.
- **Deferred to Follow-Up Work:**
  - Exposing the curated Go tools over an MCP server for external desktop clients.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **In-process curated Go tools over SQLite** `(session-settled: user-approved — chosen over raw SQL generation, pre-computed prompt snapshots, or a SQLite MCP server: guarantees accurate Net spending math and zero extra process lifecycle)` — Implements R4, R9 via four composable read-only tools: `query_transactions`, `compare_periods`, `category_and_tag_usage`, and `spending_drivers`.
- KTD2. **OpenAI-standard `tools` / `tool_calls` API with capped tool loop** `(session-settled: user-approved — chosen over prompt-only JSON or dual-parser fallback: matches modern local servers with one clean parser)` — Implements R4, R5. Cap tool-call iterations at 5 per user turn so a confused local model cannot loop indefinitely; if the local server rejects `tools`, return a clear actionable error directing the user to pick a tool-capable model in Settings.
- KTD3. **Deterministic Go tool artifacts attached to assistant messages** `(session-settled: user-approved — chosen over LLM-authored markdown links: eliminates hallucinated query params and invalid IDs)` — Implements R6, R9. Store structured tool artifacts (verified `deepLink`, preview rows, total count, and tool-call summary) as JSON on `assistant_messages` so saved threads re-render inline previews and deep links identically on reload.
- KTD4. **Extend existing `nuqs` URL state on `/transactions`** — `components/transactions/transactions-view-hooks.ts` already syncs `from`, `to`, `range`, `search`, `category`, `tag`, `accountId`, `source`, and `unreviewed` via `nuqs`. Adding `untagged`, `uncategorized`, `type` (mapped to backend `kind`), `minAmount`, and `maxAmount` preserves existing bookmarks and avoids a parallel URL parser. Implements R8.
- KTD5. **Single migration `000003` under `withMigrationLock`** — Add `assistant_threads`, `assistant_messages`, and `app_settings.llm_assistant_model` in `internal/db/migrations/000003_add_assistant_tables.{up,down}.sql`, respecting `docs/solutions/database-issues/sqlite-table-rebuild-begin-immediate-goroutes.md` (pure `CREATE TABLE` + `ALTER TABLE ADD COLUMN`, no table rebuild). Implements R2, R10.

### High-Level Technical Design

```mermaid
sequenceDiagram
  participant UI as /assistant (Next.js)
  participant API as app/api/assistant/**/route.go
  participant Chat as internal/domain/assistant_chat.go
  participant Tools as internal/domain/assistant_tools.go
  participant LLM as Local LLM (/v1/chat/completions)
  participant DB as SQLite (internal/db)

  UI->>API: POST /api/assistant/threads/[id]/messages
  API->>DB: Save user message
  API->>Chat: RunAssistantTurn(ctx, threadID, prompt)
  loop Up to 5 tool iterations
    Chat->>LLM: ChatCompletion(messages, tools, stream=true)
    alt LLM emits tool_calls
      Chat-->>UI: SSE event: tool_status ("Checking untagged transactions...")
      Chat->>Tools: Execute curated Go tool
      Tools->>DB: Read-only query (excluding Transfers/ignored)
      Tools-->>Chat: JSON result + verified deepLink + preview rows
      Chat-->>UI: SSE event: tool_artifact (deepLink, preview)
    else LLM emits assistant text deltas
      Chat-->>UI: SSE event: token (delta)
    end
  end
  Chat->>DB: Save assistant message (content + artifacts JSON + timestamp)
  Chat-->>UI: SSE event: done (messageId, createdAt)
```

### Risks & Dependencies

- **Next.js `experimental.goRoutes` SSE buffering:** No SSE endpoint exists in the repo yet. During `U5`, verify that `http.NewResponseController(w).Flush()` delivers incremental SSE events through `goRoutes` without full-response buffering; if `goRoutes` buffers, document the constraint and test with `X-Accel-Buffering: no` and `Cache-Control: no-cache, no-transform`.
- **Non-tool-capable local models:** Models that do not support OpenAI `tools` will return HTTP 400 or malformed tool calls. `U4` and `U5` surface a clear user-facing error referencing the Settings **Assistant model** override.
- **Timezone correctness:** Per `docs/solutions/logic-errors/go-loadlocation-local-pseudo-timezone-breaks-js-intl.md`, all date-range calculations in `compare_periods` and `query_transactions` must use the normalized IANA timezone from `LoadLLMRuntime`, never `"Local"`.

### Sources & Research

- Settled product and architecture decisions from the design interview.
- `CONCEPTS.md` — Canonical definitions for Net spending, Spending cycle, Transfer, and Tag.
- `internal/llm/client.go` & `internal/domain/llm_runtime.go` — Existing OpenAI-compatible local LLM client and settings loader.
- `internal/db/db.go` & `internal/db/migrations/` — SQLite WAL setup, `withMigrationLock`, and latest migration number (000005 after the baseline squash).
- `components/transactions/transactions-view-hooks.ts` & `lib/transaction-ledger.ts` — Existing `nuqs` URL filter state and API query builder.
- `docs/solutions/workflow-issues/nextjs-goroutes-bracket-dirs-break-go-test-and-vet.md` — Run Go tests on `./internal/...` and `./cmd/...` rather than root `./...`.

---

## Implementation Units

### U1. Database Migration & Assistant Persistence Layer

- **Goal:** Add SQLite tables for assistant threads/messages and the optional `llm_assistant_model` settings column, plus Go CRUD functions for thread and message persistence.
- **Requirements:** R2, R3, R10
- **Dependencies:** None
- **Files:**
  - Create: `internal/db/migrations/000003_add_assistant_tables.up.sql`
  - Create: `internal/db/migrations/000003_add_assistant_tables.down.sql`
  - Modify: `internal/db/models.go`
  - Create: `internal/domain/assistant_store.go`
  - Create: `internal/domain/assistant_store_test.go` (unit seam: catches schema/FK/cascade/ordering bugs against real in-memory SQLite; misses HTTP serialization)
- **Approach:**
  1. Add `assistant_threads` (`id`, `title`, `created_at`, `updated_at`), `assistant_messages` (`id`, `thread_id` FK with `ON DELETE CASCADE`, `role`, `content`, `artifacts_json`, `created_at`), and `ALTER TABLE app_settings ADD COLUMN llm_assistant_model TEXT NOT NULL DEFAULT ''` per `KTD5`.
  2. Add GORM models in `internal/db/models.go` and thread/message CRUD helpers in `internal/domain/assistant_store.go` (create thread, list threads ordered by `updated_at DESC`, get thread with messages, append message + bump `updated_at`, delete thread).
- **Patterns to follow:** `internal/db/migrations/000001_*.sql`, `internal/db/models.go`, `internal/domain/tags.go`.
- **Test scenarios:**
  - Happy path: creating a thread, appending user and assistant messages with `artifacts_json`, and reading them back returns messages in chronological order with intact artifact JSON.
  - Happy path: listing threads orders most-recently-updated thread first after a new message is appended.
  - Edge case: deleting a thread cascades and removes all associated `assistant_messages`.
  - Error path: requesting or appending to a non-existent thread ID returns a `NotFound` domain error.
- **Verification:** Migration `000003` applies cleanly on both fresh and existing `000002` databases, and all `assistant_store_test.go` cases pass.

### U2. Settings Assistant Model Override

- **Goal:** Allow users to configure an optional **Assistant model** override in Settings while defaulting `/assistant` to the existing `llm_model`.
- **Requirements:** R10
- **Dependencies:** U1
- **Files:**
  - Modify: `internal/domain/settings.go`
  - Modify: `internal/domain/llm_runtime.go`
  - Modify: `app/api/settings/route.go`
  - Modify: `lib/api/settings.ts`
  - Modify: `components/settings/llm-settings-sections.tsx`
  - Modify: `components/settings/use-llm-settings.ts`
  - Modify: `internal/domain/settings_test.go` (unit seam: catches fallback logic and validation; misses UI form binding)
- **Approach:**
  1. Expose `llmAssistantModel` in `AppSettingsView` and `UpdateLlmSettings` (empty string means "use default `llm_model`").
  2. Add `LoadAssistantLLMRuntime(gdb)` in `internal/domain/llm_runtime.go` that resolves `llm_assistant_model` first and falls back to `llm_model`.
  3. Add an optional **Assistant model** selector/input in the Local LLM settings tab using the already-fetched model list from `/api/settings?view=models`.
- **Patterns to follow:** `UpdateLlmSettings` in `internal/domain/settings.go`, `components/settings/llm-settings-sections.tsx`.
- **Test scenarios:**
  - Happy path: saving a non-empty `llmAssistantModel` persists it and `LoadAssistantLLMRuntime` selects it over `llm_model`.
  - Edge case: leaving `llmAssistantModel` empty causes `LoadAssistantLLMRuntime` to fall back to `llm_model`.
  - Error path: when both `llm_model` and `llm_assistant_model` are empty, `LoadAssistantLLMRuntime` returns a clear configuration error.
- **Verification:** Settings API round-trips `llmAssistantModel`, UI displays and saves the override, and `settings_test.go` passes.

### U3. Transaction Filter Extensions & URL Deep-Link Parity

- **Goal:** Extend backend transaction filtering and `/transactions` `nuqs` URL state to support `untagged`, `uncategorized`, `type` (`kind`), `minAmount`, and `maxAmount`.
- **Requirements:** R8
- **Dependencies:** None
- **Files:**
  - Modify: `internal/domain/transactions.go`
  - Modify: `internal/httpx/transactions.go` (or query-param parser where `ParseListTransactionsParams` lives)
  - Modify: `components/transactions/transactions-view-hooks.ts`
  - Modify: `lib/transaction-ledger.ts`
  - Modify: `lib/transaction-ledger.test.ts` (unit seam: catches URL-to-API param mapping; misses SQL filter execution)
  - Modify: `internal/domain/transactions_test.go` (unit seam: catches SQLite filter semantics for untagged/uncategorized/amount bounds)
- **Approach:**
  1. Add `UntaggedOnly`, `UncategorizedOnly`, `MinAmountMinor`, and `MaxAmountMinor` to `ListTransactionsParams` in `internal/domain/transactions.go` and parse them in `ParseListTransactionsParams`.
  2. Add `untagged`, `uncategorized`, `type`, `minAmount`, and `maxAmount` to `useLedgerQueryState` in `components/transactions/transactions-view-hooks.ts` and forward them in `buildLedgerParams` (`lib/transaction-ledger.ts`) per `KTD4`.
- **Patterns to follow:** Existing `unreviewedOnly` and `kind` handling in `internal/domain/transactions.go` and `useLedgerQueryState`.
- **Test scenarios:**
  - Happy path: `untagged=true` returns only transactions with zero rows in `transaction_tags`.
  - Happy path: `uncategorized=true` returns only transactions with empty/null category.
  - Happy path: `minAmount` and `maxAmount` filter transactions inclusively by minor units, and `type=expense|income|transfer` maps to `kind`.
  - Edge case: combining `untagged=true` with `from`/`to` date range and `category` applies all filters together.
  - Integration: `buildLedgerParams` translates URL query state into exact `/api/transactions` query parameters.
- **Verification:** Opening `/transactions?untagged=true&from=2026-11-01&to=2026-11-30` loads the matching filtered ledger and reflects active filters in the UI.

### U4. Local LLM Tool-Calling & Streaming Client

- **Goal:** Extend `internal/llm/client.go` to support OpenAI-compatible `tools` / `tool_calls` chat completions and `stream: true` SSE delta parsing.
- **Requirements:** R4, R5
- **Dependencies:** None
- **Files:**
  - Modify: `internal/llm/client.go`
  - Create: `internal/llm/chat_stream.go`
  - Create: `internal/llm/chat_stream_test.go` (unit seam: catches SSE chunk assembly, incremental `tool_calls` argument accumulation, and error mapping against `httptest.Server`; misses live local model quirks)
- **Approach:**
  1. Add OpenAI-compatible request/response types (`ChatMessage`, `ToolDefinition`, `ToolCall`) and `StreamChatCompletion(ctx, req, onDelta)` in `internal/llm/chat_stream.go` per `KTD2`.
  2. Assemble streamed `delta.content` chunks and streamed `delta.tool_calls` index-keyed argument fragments cleanly, handling `[DONE]` termination and context cancellation.
  3. Detect HTTP 400 / unsupported-tools responses from local servers and return a typed error so the API layer can display an actionable Settings message.
- **Patterns to follow:** `doChatCompletion` and `httptest` suites in `internal/llm/client.go` and `internal/llm/client_test.go`.
- **Test scenarios:**
  - Happy path: streamed text deltas invoke `onDelta` in order and return the assembled assistant message.
  - Happy path: streamed multi-chunk `tool_calls` (split across SSE frames by index) assemble into valid `ToolCall` structs with complete JSON arguments.
  - Error path: HTTP 400 indicating unsupported `tools` returns a typed `ErrToolsUnsupported` error.
  - Edge case: context cancellation mid-stream aborts the HTTP body read cleanly without hanging.
- **Verification:** All `chat_stream_test.go` cases pass against mock OpenAI SSE servers.

### U5. Curated Read-Only Assistant Tools & SSE Chat API

- **Goal:** Implement the four curated read-only Go tools, the capped tool-calling orchestrator, and the `/api/assistant/...` Go route handlers.
- **Requirements:** R2, R3, R4, R5, R6, R7, R9
- **Dependencies:** U1, U2, U3, U4
- **Files:**
  - Create: `internal/domain/assistant_tools.go`
  - Create: `internal/domain/assistant_tools_test.go` (unit seam: catches Net spending math, Transfer exclusion, and deterministic `deepLink` URL construction; misses LLM tool selection)
  - Create: `internal/domain/assistant_chat.go`
  - Create: `internal/domain/assistant_chat_test.go` (unit seam: catches multi-step tool loop, 5-iteration cap, persistence, and SSE event order)
  - Create: `app/api/assistant/threads/route.go`
  - Create: `app/api/assistant/threads/[id]/route.go`
  - Create: `app/api/assistant/threads/[id]/messages/route.go`
- **Approach:**
  1. Implement the four read-only tools in `internal/domain/assistant_tools.go` per `KTD1` and `KTD3`:
     - `query_transactions` — delegates to `ListTransactions`, returns count, sum, top 5 preview rows, and deterministic `/transactions?...` `deepLink`.
     - `compare_periods` — compares two date ranges for total spending, income, net spending, and per-category deltas (excluding Transfers/ignored items).
     - `category_and_tag_usage` — ranks categories and tags by usage count and total amount (supporting least-used and most-used) plus untagged/uncategorized counts with `deepLink`s.
     - `spending_drivers` — summarizes top merchants/descriptions, category concentration, recurring-looking charges, and account cashflow to ground spending-reduction advice.
  2. Implement `RunAssistantTurn` in `internal/domain/assistant_chat.go` with a system prompt enforcing read-only honesty (`R7`), the configured IANA timezone, and a 5-iteration tool cap (`KTD2`). Emit structured SSE events (`tool_status`, `tool_artifact`, `token`, `error`, `done`) and persist the final assistant message with `artifacts_json`.
  3. Wire `GET`/`POST` on `/api/assistant/threads`, `GET`/`DELETE` on `/api/assistant/threads/[id]`, and `POST` (SSE stream, supporting both new prompt and `rerunMessageId`) on `/api/assistant/threads/[id]/messages`.
- **Execution note:** Verify incremental SSE flushing through `experimental.goRoutes` early when wiring `messages/route.go`.
- **Patterns to follow:** `app/api/transactions/route.go`, `app/api/spending/summary/route.go`, `internal/httpx/route.go`.
- **Test scenarios:**
  - Happy path: `query_transactions` with `untagged=true` returns exact count, top preview rows, and `/transactions?untagged=true` deep link.
  - Happy path: `compare_periods` excludes Transfers and computes accurate category deltas between two months.
  - Happy path: `category_and_tag_usage` identifies zero-use and least-used categories accurately.
  - Integration: `RunAssistantTurn` executes a tool call, emits `tool_status` → `tool_artifact` → `token` → `done` in order, and persists the assistant message with `artifacts_json` to SQLite.
  - Edge case: if the LLM loops tool calls beyond 5 iterations, `RunAssistantTurn` stops the loop gracefully and returns a clear partial/limit message.
  - Error path: if the local LLM returns `ErrToolsUnsupported`, the SSE stream emits an `error` event referencing the Settings Assistant model override without corrupting the thread.
- **Verification:** All `assistant_tools_test.go` and `assistant_chat_test.go` tests pass, and `POST /api/assistant/threads/[id]/messages` streams SSE events end-to-end.

### U6. Dedicated `/assistant` Page & Navigation

- **Goal:** Build the `/assistant` workspace UI with thread management, starter prompt chips, SSE streaming with live tool-call status pills, inline transaction previews with new-tab deep links, and timestamped snapshot replies with Re-run.
- **Requirements:** R1, R2, R3, R5, R6
- **Dependencies:** U3, U5
- **Files:**
  - Modify: `components/app-shell.tsx`
  - Create: `lib/api/assistant.ts`
  - Create: `app/assistant/page.tsx`
  - Create: `components/assistant/assistant-view.tsx`
  - Create: `components/assistant/thread-sidebar.tsx`
  - Create: `components/assistant/message-bubble.tsx`
  - Create: `components/assistant/tool-preview-card.tsx`
  - Create: `lib/api/assistant.test.ts` (unit seam: catches SSE frame parsing and error handling; misses DOM layout)
- **Approach:**
  1. Add `/assistant` to `NAV_ITEMS` in `components/app-shell.tsx`.
  2. Create `lib/api/assistant.ts` with TanStack Query factories for thread list/detail, thread mutations, and a `fetch` `ReadableStream` SSE parser for `POST /api/assistant/threads/[id]/messages`.
  3. Build `components/assistant/` using existing shadcn/ui primitives: left thread sidebar (New chat, switch, delete), empty state with clickable starter prompt chips (`R1`), streaming message feed with live tool-call status pills (`R5`), `ToolPreviewCard` showing compact top rows + total count + `"Open in Transactions"` link with `target="_blank" rel="noopener noreferrer"` (`R6`), and timestamped snapshot replies with a Re-run button on user prompts (`R3`).
- **Patterns to follow:** `components/app-shell.tsx`, `components/transactions/transactions-view.tsx`, `lib/api/transactions.ts`.
- **Test scenarios:**
  - Happy path: `parseAssistantSSE` handles chunked `tool_status`, `tool_artifact`, `token`, and `done` events split across arbitrary stream boundaries.
  - Error path: `parseAssistantSSE` surfaces `error` events and non-2xx HTTP failures cleanly to the UI.
  - Edge case: aborting an in-flight stream via `AbortController` stops token accumulation without throwing an unhandled rejection.
- **Verification:** `/assistant` loads from the main nav, starter chips send prompts, streaming tokens and tool pills render live, deep links open `/transactions?...` in a new tab with matching filters, and saved threads reload with intact previews and Re-run support.

---

## Verification Contract

| Check | Command | Scope |
| --- | --- | --- |
| Go unit & integration tests | `go test ./internal/... ./cmd/...` | `U1`, `U2`, `U3`, `U4`, `U5` (avoids `[id]` bracket-dir failure in `app/api/`) |
| TypeScript unit tests | `bun test` | `U3`, `U6` |
| Lint & Fallow audit | `bun run lint` | All modified/created TS/TSX files |
| Fallow agent gate | `bunx fallow audit --format json --quiet --explain --gate-marker agent` | Changed files before commit/ship |
| Production build | `bun run build` | Full Next.js + `goRoutes` compilation check |

---

## Definition of Done

- All 6 implementation units (`U1`–`U6`) are implemented and verified against their test scenarios.
- All commands in the Verification Contract pass with zero newly introduced lint or Fallow `fail` findings.
- Manual end-to-end check on `/assistant` confirms: starter prompt sends, SSE streams live tool-call pills and tokens, inline preview + new-tab `/transactions?...` deep link applies exact filters, saved thread reloads as a timestamped snapshot with working Re-run, and Settings **Assistant model** override works.
- Any dead-end or experimental code from abandoned approaches is removed before handoff.
