# Local LLM Assistant Improvements

This design addresses the real failure modes observed in `assistant_messages.csv` so Spender Note's local LLM assistant reliably answers everyday personal-finance questions without asking for dates or internal IDs, mislabeling all-time data as a specific month, leaking raw schema names, or refusing open-ended spending questions. It upgrades the system prompt with live date/cycle and ledger context, adds period scoping and daily-average metrics to the analytical tools, clarifies optionality and human-readable filtering on `query_transactions`, formats currency values server-side, and adds both deterministic tests and an opt-in local-LLM replay eval script.

## Terms

- **Budget cycle** — The user's configured recurring spending period (e.g. payday-to-payday or calendar month) used to interpret "current cycle" and "last cycle". *Avoid: billing period, statement window.*

## Why

We've implemented the local LLM assistant, but real usage in `assistant_messages.csv` shows it is still not good: it repeatedly asks the user for exact dates for "this month", "last month", and "current cycle"; returns all-time spending percentages when asked about the current cycle or month; refuses to query Housing transactions without an Account ID, Tag, Search term, and other optional filters; leaks raw `Expense Minor` / `Total minor amount` labels and internal tool names like `spending_drivers`; and responds to "How could I reduce spending?" with a legalistic refusal and a menu instead of analyzing the user's actual data.

## Locked decisions

### Q1: Relative dates and budget cycle resolution

**Decision:** Inject today's date plus resolved cycle/month ranges in the system prompt, **and** accept optional named presets (`current_cycle`, `last_cycle`, `this_month`, `last_month`) in date-taking tools.

| Option | User experience | Technical correctness | Risk | Cost |
| :--- | :--- | :--- | :--- | :--- |
| **A. Prompt injection + server-side named presets** | good | good | good | good |
| B. Prompt injection only (raw `from`/`to` YYYY-MM-DD on tools) | good | mixed | mixed | good |
| C. Dedicated `resolve_date_range` tool | mixed | good | good | poor |

- **Why A won:** Injecting exact dates lets the LLM answer date questions and pick ranges immediately, while server-side named presets eliminate off-by-one and leap-year math errors on smaller local models. It is best on every axis and costs nothing here beyond a few prompt tokens.
- **Why B lost:** Relying on smaller local LLMs to transcribe or compute `YYYY-MM-DD` boundaries from prose still risks off-by-one and month-end arithmetic errors.
- **Why C lost:** Forces an extra round-trip tool call on every time-scoped question, hurting latency and token cost without improving accuracy over server-side presets.

### Q2: Period scoping for `spending_drivers` and `category_and_tag_usage`

**Decision:** Add optional date-range / period parameters to both `spending_drivers` and `category_and_tag_usage`; default to all-time only when the user does not specify a period, and always return the exact period covered in the tool result.

| Option | User experience | Technical correctness | Risk | Cost |
| :--- | :--- | :--- | :--- | :--- |
| **A. Optional period filters, default all-time, return applied period** | good | good | good | good |
| B. Optional period filters, default `current_cycle` | mixed | mixed | mixed | good |
| C. Keep both all-time only; use `query_transactions` for periods | poor | poor | mixed | mixed |

- **Why A won:** Fixes the silent all-time mismatch when users ask about "this month" or "current cycle" while keeping questions like "Which categories did I use least?" working across all history when no timeframe is given. Returning the applied date range in the tool payload prevents the LLM from mislabeling all-time numbers as a specific month. Best on every axis.
- **Why B lost:** Silently defaulting to `current_cycle` would give misleading results for naturally all-time questions like "Which categories did I use least?" when the user didn't specify a timeframe.
- **Why C lost:** `query_transactions` does not compute recurring-charge patterns or category concentration, so forcing the LLM to reconstruct drivers from raw rows is both less accurate and more expensive.

### Q4: Reshaping `query_transactions` for small local LLMs

**Decision:** Keep one `query_transactions` tool, add `required: []`, explicit per-field descriptions ("Optional. Omit unless asked"), and a system-prompt rule that every filter is optional.

| Option | User experience | Technical correctness | Risk | Cost |
| :--- | :--- | :--- | :--- | :--- |
| **A. Single tool with `required: []`, per-field optional descriptions, and prompt rule** | good | good | mixed | good |
| B. Split into slim `list_transactions` and `advanced_query_transactions` | good | good | good | mixed |
| C. Single tool, drop `accountId`, `minAmount`, `maxAmount` from schema | mixed | mixed | good | good |

- **Why A won:** Directly fixes the OpenAI-compatible schema ambiguity that caused the model to refuse queries without all 12 filters, without doubling the tool list or losing filter capabilities. Its weakest axis is risk: very small local models can still get overwhelmed by 12+ optional properties if descriptions are not crisp.
- **Why B lost:** Introduces a second overlapping transaction-lookup tool, increasing tool-definition tokens on every turn and risking tool-selection hesitation on queries that mix common and rare filters.
- **Why C lost:** Drops legitimate, already-tested filters (`minAmount`, `maxAmount`, and account filtering) and forces users back to manual `/transactions` filtering for those queries.

### Q5: Currency formatting and hiding internal schema names

**Decision:** Return pre-formatted currency strings (e.g. `IDR 17,727,521`, `USD 42.50`) under clean semantic keys (`expense`, `income`, `net_spending`) in LLM tool payloads, drop `*_minor` from the LLM-facing response, and forbid mentioning internal tool or field names in the system prompt.

| Option | User experience | Technical correctness | Risk | Cost |
| :--- | :--- | :--- | :--- | :--- |
| **A. Pre-formatted currency strings + clean keys, drop `*_minor`, prompt rule** | good | good | good | good |
| B. Return both `*_minor` integers and pre-formatted display strings | mixed | good | mixed | mixed |
| C. Keep `*_minor` payloads unchanged and rely on prompt formatting | poor | mixed | poor | good |

- **Why A won:** Formatting currency on the server guarantees zero decimal-place bugs across IDR/USD/etc. and eliminates `minor` jargon from ever entering the model's context. Best on every axis.
- **Why B lost:** Keeps `*_minor` in the LLM context where smaller models can still echo it or confuse minor units with major units, while adding payload tokens.
- **Why C lost:** Prompt-only formatting is brittle on small local models and does not prevent 100x decimal-place mistakes or `Expense Minor` leaks.

### Q7: Account and category name resolution in `query_transactions`

**Decision:** Accept human-readable `account` name (case-insensitive) instead of raw `accountId` in the LLM schema, match `category` and `tag` case-insensitively, and inject the user's active category and account names into the system prompt.

| Option | User experience | Technical correctness | Risk | Cost |
| :--- | :--- | :--- | :--- | :--- |
| **A. Human-readable `account` name, case-insensitive matching, inject active lists in prompt** | good | good | good | good |
| B. Human-readable `account` name + case-insensitive matching, no prompt injection | mixed | mixed | good | good |
| C. Keep `accountId` and only add a prompt rule not to ask for it | poor | poor | mixed | good |

- **Why A won:** Users think in account and category names, never UUIDs. Injecting the compact list of active category and account names lets the model map "food" or "BCA" to exact names on the first try without guessing or asking the user. Best on every axis.
- **Why B lost:** Without the active names in context, the model may guess near-miss category or account strings (e.g. "Dining" vs "Dining Out") and return empty results.
- **Why C lost:** Still leaves an internal UUID field in the schema that users cannot supply and small models are prone to request.

## Routine choices

- **Q3 (Open-ended advice prompts):** Proactively fetch current-cycle spending drivers first and present data-backed observations, with a brief one-line framing that it is a data summary rather than formal financial advice.
- **Q6 (Partial-period / daily-average comparisons):** Always include `days` count and `daily_average` (expense, income, net spending) for both periods in `compare_periods` alongside raw totals and category deltas.
- **Q8 (Verification & eval strategy):** Add deterministic unit tests (Go tool tests + TS prompt/schema tests) plus an opt-in local-LLM eval script (`bun run eval:assistant`) that replays the `assistant_messages.csv` prompts against the configured local model.

## Verified facts

- `lib/assistant/chat-helpers.ts`: `buildAssistantSystemPrompt(timezone)` currently injects only the IANA timezone string — it does not include today's date, current/last month boundaries, budget cycle dates, or active category/account names.
- `lib/assistant/tools.ts`: `spending_drivers` and `category_and_tag_usage` both declare `inputSchema: { type: "object", properties: {} }` (all-time only, no date/period parameters).
- `lib/assistant/tools.ts`: `query_transactions` declares 12 unannotated properties (`category`, `tag`, `accountId`, `search`, `untagged`, `uncategorized`, `unreviewed`, `type`, `from`, `to`, `minAmount`, `maxAmount`) with no `required: []` and no per-property descriptions.
- `app/api/assistant/chat/route.ts`: Loads `SavedSettingsView` from `/api/settings?view=saved` and passes `maxIterations(5)` and `systemPrompts: [buildAssistantSystemPrompt(runtime.timezone)]` into TanStack AI's `chat()`.
- `assistant_messages.csv`: Confirmed five concrete failure modes in live local-LLM transcripts: (1) asking for exact dates for "this month", "last month", and "current cycle"; (2) comparing Dec 1–8 vs Nov 2026 totals without daily averages; (3) returning identical all-time percentages for "current cycle" and "this month"; (4) refusing to query Housing transactions without `accountId`, `tag`, `search`, `type`, `uncategorized`, and amount limits; (5) printing `Expense Minor` / `Total minor amount` and leaking the tool name `` `spending_drivers` ``.

## Risks

- **Small-model schema overload on `query_transactions`:** Even with `required: []` and concise optionality descriptions, very small local models (4B–8B) may occasionally populate unwanted boolean flags (e.g. `uncategorized: false`). Mitigation: keep descriptions ultra-short and verify with `bun run eval:assistant`.
- **Prompt token growth:** Injecting active category and account names plus date/cycle boundaries adds tokens to every turn. Mitigation: keep the injected context compact (comma-separated names, active/non-archived only).
- **Local-LLM non-determinism:** The opt-in `bun run eval:assistant` script depends on whichever local model is configured in Settings, so it should remain opt-in and never gate CI.

## Deferred

None.

## Open threads

None.
