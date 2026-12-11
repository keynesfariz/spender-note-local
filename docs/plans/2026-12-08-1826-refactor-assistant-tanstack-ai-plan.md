---
title: Refactor Local LLM Financial Assistant with TanStack AI - Plan
type: refactor
date: 2026-12-08
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Refactor Local LLM Financial Assistant with TanStack AI - Plan

## Goal Capsule

- **Objective:** Users get a reliable, responsive `/assistant` experience where new threads automatically receive meaningful titles from their first prompt, and contributors get a maintainable codebase on `feat/local-llm-financial-assistant` that passes all repository quality gates with zero new `fallow` complexity, suppression, or styling regressions.
- **Means:** Replace the custom Go SSE/tool-calling loop and hand-rolled React streaming state with `@tanstack/ai` (`openaiCompatible` adapter) and `@tanstack/ai-react` (`useChat`) in a Next.js TypeScript route handler backed by Go HTTP endpoints for the four curated financial tools and SQLite persistence (`KTD1`, `KTD2`, `KTD3`).
- **Authority:** this plan's Product Contract (origin design doc removed in slimming sweep; see git history), `docs/plans/2026-12-08-1433-feat-local-llm-financial-assistant-plan.md`, and `CONCEPTS.md` govern product behavior and domain terms; `Product Contract` owns WHAT, `Planning Contract` owns HOW.
- **Execution profile:** Single pull request on `feat/local-llm-financial-assistant` (`U1` through `U5` in dependency order).
- **Stop conditions:** Stop and escalate if `@tanstack/ai-openai`'s `openaiCompatible` adapter cannot stream OpenAI-compatible `tool_calls` from the user's local LLM server, or if `bunx fallow audit` still reports any newly introduced complexity/suppression/styling finding on touched files.
- **Ownership:** Implementing agent (`ce-work`) executes `U1`–`U5` and runs the Verification Contract before handoff.

---

## Product Contract

### Summary

Refactor the local LLM financial assistant on `feat/local-llm-financial-assistant` to run LLM orchestration and streaming through `@tanstack/ai` (`openaiCompatible`) in a Next.js TypeScript route handler and `@tanstack/ai-react` (`useChat`) on the client, while keeping the four curated read-only Go financial tools and existing SQLite thread/message schema intact behind Go HTTP endpoints. Add automatic thread titling from the first user prompt, delete the obsolete Go streaming/orchestration code, and clear every `fallow` complexity, suppression, and CSS token-drift regression introduced on this branch.

### Problem Frame

The initial implementation of `docs/plans/2026-12-08-1433-feat-local-llm-financial-assistant-plan.md` on `feat/local-llm-financial-assistant` left behind hand-rolled SSE parsing in both Go and TypeScript, a 279-line `AssistantView` with critical cyclomatic/cognitive complexity, two `fallow-ignore` suppressions, CSS token-drift warnings, worsened complexity in shared settings and transactions hooks, and threads that remain titled `"New chat"` permanently. Replacing the custom chat plumbing with `@tanstack/ai` and cleaning up all branch regressions restores repository quality standards without sacrificing the tested Go financial math.

### Key Decisions

- **Move LLM orchestration to Next.js TypeScript with `@tanstack/ai` + `openaiCompatible`** `(session-settled: user-directed — chosen over keeping Go orchestration or a hybrid Go-SSE + useChat setup: delegates OpenAI-compatible streaming, tool loops, and React chat state to a maintained SDK)` — Governs R1, R2.
- **Keep the existing read-only assistant product contract and SQLite schema (`000003`)** `(session-settled: user-approved — chosen over rewriting migration 000003 to store raw TanStack AI message parts: preserves deterministic tool artifacts and avoids SDK schema lock-in)` — Governs R3, R4.
- **Automatic deterministic thread titling from the first user prompt** `(session-settled: user-approved — chosen over a second local LLM call: instant, deterministic, and zero extra local GPU latency)` — Governs R5.
- **Strict zero-new-findings quality gate across all branch regressions** `(session-settled: user-approved — chosen over assistant-only cleanup or allowing fallow warnings: restores full repo discipline on the branch)` — Governs R6, R7, R8.

### Requirements

**Orchestration & Tool Execution**
- R1. Execute assistant chat turns through a Next.js TypeScript route handler (`app/api/assistant/chat/route.ts`) using `@tanstack/ai` with an OpenAI-compatible adapter configured from the user's saved `llmBaseUrl` and resolved model (`llmAssistantModel` falling back to `llmModel`), capping tool iterations at 5 per turn and surfacing an actionable Settings error when a model does not support tool calling.
- R2. Execute all four curated read-only financial tools (`query_transactions`, `compare_periods`, `category_and_tag_usage`, `spending_drivers`) by delegating from TypeScript server tools to a single Go endpoint (`POST /api/assistant/tools`) that runs `internal/domain/assistant_tools.go` and returns both tool data and deterministic `/transactions?...` `AssistantToolArtifact` payloads.

**Persistence & Thread Behavior**
- R3. Persist user messages before streaming and persist completed assistant replies with their collected `AssistantToolArtifact[]` server-side in `app/api/assistant/chat/route.ts` via Go's thread persistence endpoint (`POST /api/assistant/threads/[id]/messages`), preserving the existing `assistant_threads` and `assistant_messages` SQLite schema (`content` + `artifacts_json`).
- R4. Preserve all existing `/assistant` user-facing features: starter prompt chips, thread create/switch/delete, live tool-call status indicators, inline `ToolPreviewCard` with verified new-tab `/transactions?...` deep links, creation timestamps, and one-click Re-run on user messages.
- R5. Automatically update a thread's title from `"New chat"` when its first user message is persisted, deriving the title deterministically by normalizing whitespace and truncating to at most 60 characters on a word boundary.

**Code Health & Cleanup**
- R6. Delete the now-unused Go LLM streaming and chat orchestration files (`internal/llm/chat_stream.go`, `internal/llm/chat_stream_test.go`, `internal/domain/assistant_chat.go`, `internal/domain/assistant_chat_test.go`) and remove hand-rolled SSE parsing from `lib/api/assistant.ts`.
- R7. Decompose `components/assistant/assistant-view.tsx` and clean up `components/assistant/message-bubble.tsx` and `components/assistant/tool-preview-card.tsx` so zero `fallow-ignore` suppressions remain and zero new `fallow` complexity or CSS token-drift findings exist.
- R8. Refactor the worsened complexity functions introduced on this branch in `components/settings/llm-settings-sections.tsx` (`LlmServerForm`) and `components/transactions/transactions-view-hooks.ts` (`hasActiveTransactionFilters`) so `bunx fallow audit` reports zero worsened or newly introduced complexity findings.

### Scope Boundaries

- **Out of scope (non-goals):**
  - Changing `/assistant` from strictly read-only to ledger-mutating — already excluded in `docs/plans/2026-12-08-1433-feat-local-llm-financial-assistant-plan.md`.
  - Modifying SQLite migration `000003` or `internal/db/models.go` — existing `content` and `artifacts_json` columns already support all required fields.
  - Cleaning up pre-existing `fallow` baseline debt outside files touched by `feat/local-llm-financial-assistant` — considered and excluded to keep the diff focused on branch regressions.
- **Deferred to Follow-Up Work:**
  - Manual thread renaming UI on the thread sidebar.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Next.js TypeScript `@tanstack/ai` chat route with `openaiCompatible` adapter** `(session-settled: user-directed — chosen over Go SSE orchestration or hybrid Go-SSE + useChat: delegates OpenAI-compatible streaming and tool-call accumulation to @tanstack/ai)` — Implements R1. Install `@tanstack/ai`, `@tanstack/ai-react`, and `@tanstack/ai-openai` (using its OpenAI-compatible adapter configured with `baseURL` from `GET /api/settings`). Derive the internal loopback origin from the incoming `Request` URL so the route works on any local port.
- KTD2. **Single Go tool-dispatch endpoint (`POST /api/assistant/tools`)** `(session-settled: user-approved — chosen over calling public REST endpoints and recomputing math in TypeScript: keeps CONCEPTS.md Net spending math and deterministic deep links in one tested Go package)` — Implements R2. Accept `{ name, args }` JSON, invoke `domain.ExecuteAssistantTool(gdb, name, rawArgs)`, and return `{ data, artifact }`.
- KTD3. **JSON-only Go message persistence endpoint (`POST /api/assistant/threads/[id]/messages`)** `(session-settled: user-approved — chosen over client-side onFinish persistence or storing raw TanStack AI parts: guarantees persistence even on tab close and avoids SDK schema lock-in)` — Implements R3, R5. Replace the old SSE handler at `app/api/assistant/threads/[id]/messages/route.go` with a JSON endpoint that appends a `user` or `assistant` message (with optional `artifacts`) via `domain.AppendAssistantMessage` and automatically updates the thread title on the first user message when `thread.Title == "New chat"`.
- KTD4. **Modular React `/assistant` view backed by `@tanstack/ai-react` `useChat`** — Implements R4, R7. Replace manual `ReadableStream` / `parseAssistantSSE` logic in `lib/api/assistant.ts` and `components/assistant/assistant-view.tsx` with `useChat` connected to `/api/assistant/chat`. Split `AssistantView` into small, focused hooks/subcomponents (thread selection/mutations, message list + starter empty state, composer form) and replace arbitrary Tailwind values (`grid-cols-[220px_1fr]`, `min-h-[calc(100vh-7rem)]`, `max-w-[85%]`) with standard Tailwind utilities to eliminate CSS token drift.
- KTD5. **Extract small pure helpers to clear worsened `fallow` complexity** — Implements R8. Simplify `hasActiveTransactionFilters` in `components/transactions/transactions-view-hooks.ts` (array/predicate check instead of chained `||` branches) and extract sub-sections in `LlmServerForm` (`components/settings/llm-settings-sections.tsx`) to bring both functions below complexity thresholds without changing behavior.

### High-Level Technical Design

```mermaid
sequenceDiagram
  participant UI as /assistant (useChat)
  participant ChatTS as app/api/assistant/chat/route.ts
  participant SettingsGo as GET /api/settings (Go)
  participant StoreGo as POST /api/assistant/threads/[id]/messages (Go)
  participant ToolsGo as POST /api/assistant/tools (Go)
  participant LLM as Local LLM (/v1/chat/completions)

  UI->>ChatTS: POST /api/assistant/chat (threadId, messages, rerunMessageId?)
  ChatTS->>SettingsGo: Load llmBaseUrl, model, timezone
  ChatTS->>StoreGo: Save user message (auto-titles "New chat" thread)
  ChatTS->>LLM: @tanstack/ai chat() with openaiCompatible + 4 tools (max 5 loops)
  loop Tool calls
    LLM-->>ChatTS: tool_call(name, args)
    ChatTS->>ToolsGo: POST /api/assistant/tools
    ToolsGo-->>ChatTS: { data, artifact }
    ChatTS-->>UI: SSE tool status + result
  end
  LLM-->>ChatTS: Assistant text deltas
  ChatTS-->>UI: SSE token stream
  ChatTS->>StoreGo: Save assistant message + collected artifacts[]
```

### Risks & Dependencies

- **Local loopback URL resolution:** `app/api/assistant/chat/route.ts` must derive the Go API origin from `new URL(request.url).origin` (never hardcoded `localhost:3000`) so it works on custom dev ports.
- **OpenAI-compatible adapter quirks:** Some local servers (LM Studio, Ollama, llama.cpp) require a non-empty placeholder `apiKey` (e.g., `"local"`) in the OpenAI-compatible adapter even when auth is disabled; `app/api/assistant/chat/route.ts` must supply a fallback key and map 400/tool-unsupported errors to a clear Settings message.
- **Go test command scope:** Per `docs/solutions/workflow-issues/nextjs-goroutes-bracket-dirs-break-go-test-and-vet.md`, always run Go tests on `./internal/...` and `./cmd/...` rather than `./...`.

### Sources & Research

- Settled architecture and cleanup decisions from the design interview.
- `docs/plans/2026-12-08-1433-feat-local-llm-financial-assistant-plan.md` — Original feature plan and product requirements (R1–R10).
- `internal/domain/assistant_store.go` & `internal/domain/assistant_tools.go` — Existing SQLite thread/message store and four curated read-only Go tools.
- `app/api/assistant/threads/[id]/messages/route.go` — Existing SSE route to be replaced with JSON persistence.
- `components/assistant/assistant-view.tsx`, `components/assistant/message-bubble.tsx`, `lib/api/assistant.ts` — Frontend files with `fallow` hotspots and `fallow-ignore` suppressions.

---

## Implementation Units

### U1. Go Tool Endpoint, JSON Message Persistence, Auto-Titling, and Dead-Code Removal

- **Goal:** Expose `POST /api/assistant/tools`, convert `POST /api/assistant/threads/[id]/messages` to JSON persistence with automatic thread titling, and delete the obsolete Go LLM streaming/orchestration files.
- **Requirements:** R2, R3, R5, R6
- **Dependencies:** None
- **Files:**
  - Create: `app/api/assistant/tools/route.go`
  - Modify: `app/api/assistant/threads/[id]/messages/route.go`
  - Modify: `internal/domain/assistant_store.go`
  - Modify: `internal/domain/assistant_store_test.go` (unit seam: catches auto-titling rules, truncation boundaries, and persistence against in-memory SQLite; misses HTTP routing)
  - Modify: `internal/domain/assistant_tools.go` (remove unused `AssistantToolDefinitions` / `internal/llm` import if no longer referenced)
  - Delete: `internal/llm/chat_stream.go`, `internal/llm/chat_stream_test.go`, `internal/domain/assistant_chat.go`, `internal/domain/assistant_chat_test.go`
- **Approach:**
  1. Add a deterministic `DeriveAssistantThreadTitle(prompt string) string` helper in `internal/domain/assistant_store.go` that collapses whitespace and truncates to at most 60 characters on a word boundary; invoke it inside `AppendAssistantMessage` when `role == "user"` and `thread.Title == "New chat"`.
  2. Create `app/api/assistant/tools/route.go` (`POST`) per `KTD2`, decoding `{ name, args }`, calling `domain.ExecuteAssistantTool`, and returning `{ data, artifact }`.
  3. Replace `app/api/assistant/threads/[id]/messages/route.go` (`POST`) per `KTD3` to accept `{ role, content, artifacts }` (or `{ rerunMessageId }` lookup) and persist via `domain.AppendAssistantMessage`, returning the created `AssistantMessageView` plus updated thread title.
  4. Delete `internal/llm/chat_stream.go`, `internal/llm/chat_stream_test.go`, `internal/domain/assistant_chat.go`, and `internal/domain/assistant_chat_test.go`, and clean up any unused `llm.ToolDefinition` references in `internal/domain/assistant_tools.go`.
- **Patterns to follow:** `app/api/assistant/threads/route.go`, `internal/domain/assistant_store.go`, `internal/httpx/route.go`.
- **Test scenarios:**
  - Happy path: appending the first user message to a `"New chat"` thread updates `thread.Title` to the normalized prompt.
  - Edge case: a prompt longer than 60 characters truncates cleanly at a word boundary without cutting a word in half.
  - Edge case: appending a second user message or an assistant message does not overwrite an already-titled thread.
  - Error path: `POST /api/assistant/tools` with invalid JSON or missing tool name returns HTTP 400.
- **Verification:** `go test ./internal/... ./cmd/...` passes with zero references to deleted files.

### U2. Install TanStack AI & Implement Next.js Chat Orchestration Route

- **Goal:** Add `@tanstack/ai`, `@tanstack/ai-react`, and `@tanstack/ai-openai`, and implement `app/api/assistant/chat/route.ts` to orchestrate local LLM streaming, tool execution via Go, and server-side message persistence.
- **Requirements:** R1, R2, R3
- **Dependencies:** U1
- **Files:**
  - Modify: `package.json` (and lockfile)
  - Create: `lib/assistant/tools.ts` (server tool definitions and Go `/api/assistant/tools` bridge)
  - Create: `lib/assistant/chat-helpers.ts` (system prompt builder, artifact collector, error mapper)
  - Create: `lib/assistant/chat-helpers.test.ts` (unit seam: catches system prompt timezone grounding, artifact collection, and tool-unsupported error mapping; misses live local LLM streaming)
  - Create: `app/api/assistant/chat/route.ts`
- **Approach:**
  1. Install `@tanstack/ai`, `@tanstack/ai-react`, and `@tanstack/ai-openai`.
  2. Define the four server tools (`query_transactions`, `compare_periods`, `category_and_tag_usage`, `spending_drivers`) in `lib/assistant/tools.ts`, each forwarding arguments to `${origin}/api/assistant/tools`, capturing the returned `AssistantToolArtifact` in a per-turn collector, and returning `data` to the model.
  3. In `app/api/assistant/chat/route.ts` per `KTD1` and `KTD3`: load settings from `${origin}/api/settings`, resolve `llmAssistantModel || llmModel` and `timezone`, persist the user message via `${origin}/api/assistant/threads/${threadId}/messages`, run `chat()` with the `openaiCompatible` adapter and a 5-step tool cap, stream via `toServerSentEventsResponse`, and persist the final assistant reply + collected artifacts on stream completion.
  4. Map local LLM unsupported-tools / connection errors to clear user-facing messages referencing Settings.
- **Patterns to follow:** Existing `lib/api/*.ts` fetch helpers and `internal/domain/assistant_tools.go` tool schemas.
- **Test scenarios:**
  - Happy path: system prompt includes the configured IANA timezone and read-only honesty rules.
  - Happy path: artifact collector deduplicates/preserves deterministic `AssistantToolArtifact` payloads returned by the Go tool bridge.
  - Error path: unsupported-tools errors map to an actionable message pointing to Settings **Assistant model**.
- **Verification:** `bun test lib/assistant/chat-helpers.test.ts` and `bun run typecheck` pass.

### U3. Refactor `/assistant` Frontend to `@tanstack/ai-react` `useChat`

- **Goal:** Replace custom SSE parsing and monolithic state in `components/assistant/` and `lib/api/assistant.ts` with `useChat`, modular subcomponents, and standard Tailwind classes.
- **Requirements:** R4, R6, R7
- **Dependencies:** U2
- **Files:**
  - Modify: `lib/api/assistant.ts` (remove `parseAssistantSSE`, `sendAssistantMessage`, and `fallow-ignore`)
  - Modify: `lib/api/assistant.test.ts` (unit seam: catches thread query/mutation keys and persisted-message-to-UI mapping; misses browser rendering)
  - Create: `components/assistant/use-assistant-chat.ts` (thread selection, `useChat` wiring, Re-run, and query invalidation on finish)
  - Create: `components/assistant/assistant-empty-state.tsx` (starter prompt chips)
  - Create: `components/assistant/assistant-composer.tsx` (prompt textarea + send/stop controls)
  - Modify: `components/assistant/assistant-view.tsx` (remove `fallow-ignore`, slim to layout composition, fix CSS token drift)
  - Modify: `components/assistant/message-bubble.tsx` (simplify complexity and replace `max-w-[85%]` with standard utility e.g. `max-w-3xl` or `max-w-4/5`)
  - Modify: `components/assistant/tool-preview-card.tsx` (keep complexity below threshold)
- **Approach:**
  1. Remove `parseAssistantSSE`, `sendAssistantMessage`, and `// fallow-ignore-next-line complexity` from `lib/api/assistant.ts`, keeping thread list/get/create/delete React Query options and adding a pure mapper from persisted `AssistantMessage[]` to `useChat` initial messages.
  2. Wire `useChat` from `@tanstack/ai-react` in `components/assistant/use-assistant-chat.ts` targeting `/api/assistant/chat`, refreshing `assistantThreadQuery(threadId)` and `assistantThreadsQueryKey` on turn completion so auto-updated titles and saved timestamps appear immediately.
  3. Decompose `AssistantView` into `AssistantEmptyState`, `AssistantComposer`, and `MessageBubble` so every function stays well under `fallow`'s complexity and size thresholds, and replace arbitrary Tailwind classes (`grid-cols-[220px_1fr]`, `min-h-[calc(100vh-7rem)]`, `max-w-[85%]`) with standard Tailwind tokens.
- **Patterns to follow:** `components/transactions/transactions-view.tsx`, `components/settings/use-llm-settings.ts`.
- **Test scenarios:**
  - Happy path: persisted `AssistantMessage[]` with `artifacts` maps cleanly into `useChat` messages without losing `deepLink` or `previewRows`.
  - Edge case: switching threads resets active chat state cleanly and loads the target thread's persisted messages.
  - Integration: sending a first message in a `"New chat"` thread invalidates the threads list so the derived title renders in `ThreadSidebar`.
- **Verification:** `bun test lib/api/assistant.test.ts`, `bun run typecheck`, and `bunx fallow audit` report zero findings in `components/assistant/` and `lib/api/assistant.ts`.

### U4. Clear Worsened `fallow` Complexity in Settings and Transactions Hooks

- **Goal:** Bring `LlmServerForm` and `hasActiveTransactionFilters` back below `fallow` complexity thresholds without changing behavior.
- **Requirements:** R8
- **Dependencies:** None
- **Files:**
  - Modify: `components/settings/llm-settings-sections.tsx`
  - Modify: `components/transactions/transactions-view-hooks.ts`
  - Modify: `lib/transaction-ledger.test.ts` (unit seam: verifies active filter detection and URL param parity; misses React hook rendering)
- **Approach:**
  1. In `components/transactions/transactions-view-hooks.ts` per `KTD5`, replace the 11-branch `||` chain in `hasActiveTransactionFilters` with a concise data-driven check over string/boolean/numeric filter fields.
  2. In `components/settings/llm-settings-sections.tsx` per `KTD5`, extract the model-selection fields (default model + assistant model override) into a small focused subcomponent so `LlmServerForm` drops below cyclomatic/size thresholds.
- **Patterns to follow:** Existing subcomponents in `components/settings/llm-settings-sections.tsx`.
- **Test scenarios:**
  - Happy path: `hasActiveTransactionFilters` returns `true` for each individual filter (`untagged`, `uncategorized`, `type`, `minAmount`, `maxAmount`, etc.) and `false` when all filters are empty/default.
- **Verification:** `bun test` passes and `bunx fallow audit` reports zero worsened complexity findings for `llm-settings-sections.tsx` and `transactions-view-hooks.ts`.

### U5. End-to-End Verification & Strict Quality Gate Audit

- **Goal:** Verify the full refactored assistant flow and confirm every repo quality gate passes cleanly.
- **Requirements:** R1–R8
- **Dependencies:** U1, U2, U3, U4
- **Files:**
  - Verify only (no planned code changes unless gate reveals a residual finding)
- **Approach:**
  1. Run the full Go test suite, Bun test suite, TypeScript typecheck, ESLint, and `bunx fallow audit --format json --quiet --explain --gate-marker agent`.
  2. Confirm zero newly introduced `fallow` complexity, dead-code, styling, or diff-risk (`added-suppression`) findings remain on the branch.
- **Patterns to follow:** `AGENTS.md` quality and verification rules.
- **Test scenarios:**
  - Test expectation: none -- verification-only unit running existing automated suites and static analysis gates.
- **Verification:** All commands in the Verification Contract exit 0 with zero new `fallow` findings.

---

## Verification Contract

| Check | Command | Required Outcome |
| --- | --- | --- |
| Go unit & domain tests | `go test ./internal/... ./cmd/...` | Exit 0; all assistant store and tool tests pass |
| TypeScript unit tests | `bun test` | Exit 0; all assistant and transaction ledger tests pass |
| TypeScript typecheck | `bun run typecheck` | Exit 0; zero type errors |
| Lint + Fallow audit | `bun run lint` | Exit 0; zero ESLint errors |
| Fallow agent gate | `bunx fallow audit --format json --quiet --explain --gate-marker agent` | No `fail` verdict; zero newly introduced complexity, CSS token-drift, or `added-suppression` findings on branch files |

---

## Definition of Done

- All implementation units (`U1`–`U5`) are complete and verified against the Verification Contract.
- `@tanstack/ai` (`openaiCompatible`) and `@tanstack/ai-react` (`useChat`) handle assistant streaming and tool-call loops, with all four curated Go tools executing through `POST /api/assistant/tools`.
- New threads automatically update their title from `"New chat"` on the first user message.
- All obsolete Go streaming/chat files (`chat_stream.go`, `assistant_chat.go`, and their tests) and any abandoned-attempt code are removed.
- Zero `fallow-ignore` suppressions and zero newly introduced or worsened `fallow` complexity/styling findings remain on `feat/local-llm-financial-assistant`.
