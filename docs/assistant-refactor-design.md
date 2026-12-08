# Refactor Local LLM Financial Assistant & TanStack AI Adoption

This design replaces the custom Go LLM streaming/orchestration loop and high-complexity React chat state on `feat/local-llm-financial-assistant` with `@tanstack/ai` (using its `openaiCompatible` adapter) and `@tanstack/ai-react` (`useChat`) in a Next.js TypeScript route handler, while keeping the four curated read-only Go financial tools and SQLite persistence (`000003`) intact behind clean Go HTTP endpoints. It also restores repository quality standards by removing all newly introduced `fallow` complexity regressions, `fallow-ignore` suppressions, and CSS token drift, and fixes automatic thread titling so new threads do not remain named `"New chat"`.

## Terms

- **Orchestration layer** — The server-side code that calls the local LLM, runs the capped tool-calling loop, and streams SSE events to the browser. *Avoid: backend, AI layer.*
- **Curated Go tools** — The four read-only SQLite financial query functions in `internal/domain/assistant_tools.go` that compute Net spending and deterministic `/transactions` deep links. *Avoid: SQL tools, MCP tools.*

## Why

The initial implementation of `docs/plans/2026-12-08-1433-feat-local-llm-financial-assistant-plan.md` on `feat/local-llm-financial-assistant` introduced code smells, UI bugs (such as rendering `<Button render={<a ... />} />` without `nativeButton={false}`), high-complexity functions flagged by `bunx fallow audit`, `fallow-ignore` suppressions, and a missing automatic thread title update (leaving threads stuck as `"New chat"`). Moving the orchestration layer and chat UI to `@tanstack/ai` + `@tanstack/ai-openai` (`openaiCompatible`) + `@tanstack/ai-react` replaces the hand-rolled SSE/chat plumbing with a maintained SDK while cleaning up every quality regression on the branch.

## Locked decisions

### Q1: Where should the LLM orchestration layer live?

**Decision: Option B — Move orchestration to Next.js TS with `@tanstack/ai` + `openaiCompatible`, calling Go HTTP endpoints for the 4 tools and thread storage.**

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| A: Keep Go orchestration, refactor the React frontend and Go/TS hotspots without adding `@tanstack/ai` | good | good | good | good |
| **B: Move orchestration to Next.js TS with `@tanstack/ai` + `openaiCompatible`, calling Go HTTP endpoints for the 4 tools and thread storage** | **good** | **mixed** | **mixed** | **mixed** |
| C: Keep Go orchestration, adopt `@tanstack/ai-react` (`useChat`) on the frontend by matching its SSE wire format in Go | good | mixed | mixed | good |

**Rejected options:**
- **Option A** was rejected because the user prefers delegating the OpenAI-compatible streaming, tool-calling loop, and React chat state to `@tanstack/ai` rather than maintaining custom Go SSE and React streaming code.
- **Option C** was rejected because maintaining a Go SSE encoder that mirrors `@tanstack/ai-react`'s wire protocol creates brittle coupling without gaining `@tanstack/ai`'s server-side tool loop.

### Q4: How should the Next.js TypeScript orchestration route execute the four curated Go tools?

**Decision: Option A — Expose one internal Go tool-execution endpoint (`POST /api/assistant/tools`) that dispatches to `internal/domain/assistant_tools.go` and returns `{ data, artifact }`.**

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A: Expose one internal Go tool-execution endpoint (`POST /api/assistant/tools`) that dispatches to `internal/domain/assistant_tools.go` and returns `{ data, artifact }`** | **good** | **good** | **good** | **good** |
| B: Call existing public Go REST endpoints (`/api/transactions`, `/api/spending/summary`) from TS and recompute comparisons, usage rankings, and deep links in TypeScript | good | poor | poor | mixed |

**Rejected options:**
- **Option B** was rejected because duplicating `CONCEPTS.md` Net spending math, Transfer exclusion, usage rankings, and deterministic `/transactions?...` deep-link construction in TypeScript would create two diverging implementations of core financial logic.

### Q5: How should assistant messages and tool artifacts be persisted across reloads?

**Decision: Option A — Keep the existing SQLite schema (`content` + `artifacts_json`) and Go thread CRUD endpoints; map persisted messages into `useChat` on load and save completed turns via Go.**

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A: Keep the existing SQLite schema (`content` + `artifacts_json`) and Go thread CRUD endpoints; map persisted messages into `useChat` on load and save completed turns via Go** | **good** | **good** | **good** | **good** |
| B: Replace `content` + `artifacts_json` with raw TanStack AI `UIMessage` JSON parts in SQLite so `useChat` hydrates without mapping | good | mixed | poor | good |

**Rejected options:**
- **Option B** was rejected because coupling the SQLite schema directly to `@tanstack/ai`'s internal message-part shape creates format lock-in and requires rewriting migration `000003` and `internal/domain/assistant_store.go`.

### Q7: Who saves user and assistant messages to SQLite during a chat turn?

**Decision: Option A — Server-side in `app/api/assistant/chat/route.ts`: save the user message before streaming and save the assistant reply + tool artifacts when the stream completes.**

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A: Server-side in `app/api/assistant/chat/route.ts`: save the user message before streaming and save the assistant reply + tool artifacts when the stream completes** | **good** | **good** | **good** | **good** |
| B: Client-side in the React component: call Go's message-save endpoint from `useChat`'s `onFinish` callback | mixed | mixed | poor | good |

**Rejected options:**
- **Option B** was rejected because client-side persistence can drop messages or tool artifacts if the user switches threads or closes the tab mid-stream, and pushes persistence orchestration into React components.

## Routine choices

- **Q2 (Cleanup scope):** Clean all branch regressions — refactor `components/assistant/*` and `lib/api/assistant.ts`, remove added `fallow-ignore` suppressions, and fix worsened complexity in `components/settings/llm-settings-sections.tsx` and `components/transactions/transactions-view-hooks.ts`.
- **Q3 (Quality gate):** Enforce a strict exit gate: zero new `fallow` complexity or styling findings, zero added `fallow-ignore` suppressions, plus green `bun run lint`, `bun run typecheck`, `bun test`, and `go test ./internal/... ./cmd/...`.
- **Q6 (Unused Go orchestration files):** Delete `internal/llm/chat_stream.go`, `internal/domain/assistant_chat.go`, and the old SSE `app/api/assistant/threads/[id]/messages/route.go` (replacing the messages route with a simple JSON append endpoint for server-side persistence), along with their obsolete tests, so zero dead code remains.
- **Q8 (Automatic thread titling):** Derive the thread title deterministically from the first user prompt (whitespace-normalized and truncated to ~60 characters at a word boundary) server-side when saving the first message in a `"New chat"` thread.

## Verified facts

- The repository uses Next.js 16.5.1 with `experimental.goRoutes` serving Go API handlers (`app/api/**/route.go`) alongside SQLite (`internal/db`, migration `000003` already creates `assistant_threads`, `assistant_messages`, and `app_settings.llm_assistant_model`).
- `bunx fallow audit` on `feat/local-llm-financial-assistant` currently reports 9 high-complexity functions (including `AssistantView` at 279 lines, `runPrompt` at CC=10 / cognitive=15, and worsened complexity in `hasActiveTransactionFilters` and `LlmServerForm`), 2 newly added `fallow-ignore` suppressions (`components/assistant/assistant-view.tsx:61`, `lib/api/assistant.ts:125`), and 3 introduced CSS token-drift findings in `components/assistant/`.
- `@tanstack/ai` + `@tanstack/ai-react` + `@tanstack/ai-openai` (with `openaiCompatible` utilities) are not yet installed in `package.json` and will be added during implementation.

## Risks

- **Loopback HTTP hop & auth/base URL resolution:** `app/api/assistant/chat/route.ts` calls Go endpoints (`/api/settings`, `/api/assistant/tools`, `/api/assistant/threads/[id]/messages`) on the local Next.js server; the base URL must be derived reliably from the incoming `Request` origin so it works on any local port.
- **TanStack AI adapter version & OpenAI-compatible local server quirks:** Local LLM servers (LM Studio, Ollama, llama.cpp) vary in how they stream `tool_calls` and report unsupported `tools`. Error mapping in `app/api/assistant/chat/route.ts` must still surface a clear message pointing users to the Settings **Assistant model** override.
- **Shared hook refactoring:** Reducing complexity in `components/transactions/transactions-view-hooks.ts` and `components/settings/llm-settings-sections.tsx` touches shared UI flows and must be covered by existing tests and typecheck.

## Deferred

None.

## Open threads

None.
