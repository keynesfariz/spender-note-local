# Local LLM Financial Assistant — Design Document

A dedicated `/assistant` page in `spender-note-local` that lets users ask natural-language questions about their spending, categories, tags, and transactions using their local OpenAI-compatible LLM. The Go backend exposes a small set of curated, read-only, composable tools over SQLite via the standard OpenAI `tools` / `tool_calls` API, streams replies and live tool-call status over SSE, persists conversation threads in SQLite as timestamped snapshots with one-click Re-run, and returns Go-verified `/transactions?...` deep links alongside compact inline previews that open in a new browser tab.

## Terms

- **Curated tool** — An in-process, read-only Go function registered with the LLM via the OpenAI `tools` API that enforces domain rules (such as excluding transfers and ignored items from spending). *Avoid: raw SQL tool, MCP tool.*
- **Deep link** — A Go-constructed `/transactions?...` URL with validated filter query parameters, rendered as a clickable card that opens in a new browser tab. *Avoid: LLM-generated link.*
- **Snapshot reply** — A persisted assistant message stored in SQLite with its creation timestamp; numbers are not silently mutated later, and the user can click Re-run to re-execute the prompt against current data. *Avoid: live reply.*

## Why

The user wants to leverage the local LLM beyond email extraction and enrichment so they can ask anything about their personal finance data — for example, *"What categories are least used?"*, *"Show me spending comparison between last month"*, *"Show me any untagged txs"* (getting a link to the transactions page with query params to enable filtering), or *"What should I do to reduce my spending?"*.

## Locked decisions

### 1. Assistant placement in the UI (Q1)

**Decision:** Dedicated `/assistant` page in the main navigation.

| Option | UX | Correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| Global slide-over drawer (header trigger + keyboard shortcut) that stays open across route changes | good | good | good | good |
| **Dedicated `/assistant` page in the main navigation** | **mixed** | **good** | **good** | **good** |
| Embedded prompt panel on the Dashboard page only | poor | good | good | good |

**Why alternatives lost:**
- *Global slide-over drawer* was not chosen because the user prefers a dedicated full-page workspace for financial Q&A and thread history, paired with opening `/transactions?...` deep links in a new browser tab (Q4) so the assistant stays open side-by-side.
- *Embedded prompt panel on the Dashboard* was rejected because it cramps the dashboard and buries multi-turn conversations and saved threads.

### 2. Local LLM data-access architecture (Q2)

**Decision:** Curated Go tools (spending summary, category/tag usage, transaction filter/count, period comparison) called in-process by the Go backend.

| Option | UX | Correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **Curated Go tools called by the LLM** | **good** | **good** | **good** | **mixed** |
| LLM generates read-only SQLite SQL queries executed directly against the database | good | poor | poor | mixed |
| Pre-computed compact summary snapshot stuffed into the system prompt on every turn (no tool loop) | mixed | mixed | good | good |

**Why alternatives lost:**
- *Read-only SQL generation* (including via a generic SQLite MCP server) was rejected because smaller local models frequently produce invalid SQLite syntax or omit domain rules like excluding transfers and ignored items, leading to silent financial inaccuracies.
- *Pre-computed summary snapshot* was rejected because it cannot answer arbitrary filtered transaction lookups (like untagged transactions or custom date ranges) without blowing up the local model's context window.
- *Trade-off acknowledged:* Curated tools have a `mixed` cost rating because a tool-calling loop adds a second local LLM round-trip per question, and questions outside the curated tool set must be answered honestly as unsupported (with a fallback `/transactions?...` link) rather than guessed.

### 3. Read-only vs. mutating assistant (Q8)

**Decision:** Strictly read-only — the assistant analyzes, advises, and deep-links to `/transactions?...` for manual edits.

| Option | UX | Correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **Strictly read-only — analyze, advise, and deep-link to `/transactions?...` for manual edits** | **good** | **good** | **good** | **good** |
| Read-only by default, plus propose bulk actions (tag/recategorize) behind an explicit Confirm button | good | mixed | mixed | good |
| Allow the assistant to apply edits directly when asked | mixed | poor | poor | good |

**Why alternatives lost:**
- *Confirmable bulk actions* and *direct edits* were rejected for v1 because write actions on local models introduce high mistake risk, require confirmation/undo flows, and are unnecessary when deep links already land the user directly on the filtered transaction set.

### 4. Tool-calling protocol with local LLMs (Q9)

**Decision:** Use the OpenAI-standard `tools` / `tool_calls` API directly, and show a clear error if the active model does not support tool calling.

| Option | UX | Correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **Use OpenAI-standard `tools` / `tool_calls` API directly** | **good** | **good** | **mixed** | **good** |
| Use native `tools` API with automatic fallback to a prompt-based JSON tool loop | good | mixed | good | mixed |
| Prompt-only JSON tool protocol for all models | mixed | poor | mixed | mixed |

**Why alternatives lost:**
- *Native `tools` + prompt JSON fallback* was rejected because maintaining two parallel tool-calling parsers doubles the brittle surface area in Go.
- *Prompt-only JSON* was rejected because modern local servers (Ollama, llama.cpp, LM Studio, MLX) support native `tools` reliably and prompt-only parsing is error-prone.
- *Trade-off acknowledged:* Weakest axis is `risk` — a user configured with an older or non-tool-tuned local model will hit an error and need to select a tool-capable model in Settings (mitigated by Q11's optional Assistant model override).

## Routine choices

- **Conversation persistence (Q3):** Persist full conversation threads in SQLite so users can revisit past analyses and return to `/assistant` without losing state.
- **Deep-link presentation & navigation (Q4):** Render a compact inline preview (top rows + count) inside the chat message alongside a link to `/transactions?...` that opens in a new browser tab.
- **Streaming & latency feedback (Q5):** Stream assistant tokens via SSE and display live tool-call status pills (e.g. *"Checking untagged transactions…"*).
- **Stale numbers in saved threads (Q6):** Display the reply timestamp on each assistant message as a historical snapshot, and provide a one-click **Re-run** action on any user prompt.
- **Transactions URL query parameters (Q7):** Sync `TransactionsView` filters with URL query params across all four groups:
  - Category & tag: `category`, `tag`, `untagged=true`, `uncategorized=true`
  - Date range: `from`, `to`
  - Account, type, & search: `account`, `type` (`expense|income|transfer`), `q`
  - Amount & review: `minAmount`, `maxAmount`, `needsReview=true`
- **Deterministic deep-link construction (Q10):** Go tools construct and return the verified `deepLink` URL and preview rows as structured metadata; the frontend renders the preview and link card directly rather than relying on the LLM to emit markdown URLs.
- **Model configuration (Q11):** Default `/assistant` to the existing model configured in Settings, with an optional **Assistant model** override in Settings (using the same local LLM server URL).
- **Initial curated Go tool set (Q12):** Ship v1 with four composable read-only tools:
  - `query_transactions` — filter by category, tag, untagged/uncategorized, date range, account, type, amount, and search; returns count, sum, top preview rows, and verified `/transactions?...` deep link.
  - `compare_periods` — side-by-side spending, income, and per-category deltas between two date ranges (e.g. this month vs. last month).
  - `category_and_tag_usage` — least/most used categories and tags, transaction counts, totals, and untagged/uncategorized counts.
  - `spending_drivers` — top merchants, recurring charges, category concentration, and account cashflow to ground *"how do I reduce spending?"* advice.
- **Empty state on `/assistant` (Q13):** Show clickable starter prompt chips (e.g. *"Least used categories"*, *"Compare this month vs last month"*, *"Show untagged transactions"*, *"How can I reduce spending?"*) that send immediately on click.

## Verified facts

- `internal/llm/client.go` already talks to a local OpenAI-compatible HTTP server (default `http://localhost:9931/v1`) via `net/http`.
- The Go backend (`app/api/.../route.go`, `internal/db`, `internal/domain`) owns SQLite access and domain logic.
- `app/transactions/page.tsx` renders `TransactionsView` inside `<Suspense>`, and `components/transactions/` does not currently read `useSearchParams` — adding URL query-param synchronization to `TransactionsView` is required for deep links.

## Risks

- **Non-tool-capable local models:** If the user's configured model does not support OpenAI `tools` / `tool_calls`, requests will fail. Mitigation: surface a clear actionable error pointing to the Settings **Assistant model** override.
- **Local LLM latency on multi-tool turns:** Questions like *"What should I do to reduce my spending?"* may trigger 2–3 tool calls plus a long generation. Mitigation: SSE token streaming and live tool-call status pills (Q5) keep progress visible.
- **Tool coverage gaps:** Ad-hoc questions outside the four curated tools cannot be answered directly. Mitigation: instruct the system prompt to state clearly what it cannot compute instead of hallucinating, and link to the closest `/transactions?...` view.

## Deferred

None.

## Open threads

None.
