# Rename, Reposition, and Redesign — Design Doc

> **Supersession note (2026-12-11):** The canonical name decided below as Postledger was changed to **CashNote** during planning (slug `cashnote`). This document remains the decision record; `docs/plans/2026-12-11-1239-refactor-cashnote-rename-redesign-plan.md` governs execution.

Postledger is the new canonical name for the local-first spending tracker currently split between `PortSpenderNote` (code, repo, docs) and `Spender` (UI): a full-sweep rename to `postledger` everywhere, a persona-first repositioning for privacy-conscious self-hosters (with Indonesian multi-bank users as the secondary persona), an evolution — not a replacement — of the Warm Bankbook design system sequenced core-loop-first, and a hybrid landing-page-plus-manual README whose full drop-in text is Appendix A and whose living rename/redesign checklist is `docs/postledger-rename-and-redesign-inventory.md`. No visual was produced for this grill, so there is no visual export to link.

## Terms

- **Persona** — Primary: privacy-conscious self-hoster comfortable with Gmail plus a local LLM, desktop-first and IDR-aware; secondary emphasis settled separately. Avoid: target audience, users.
- **Secondary persona** — The nearest user type the README examples and redesign priorities favour after the primary persona. Avoid: target audience.
- **Working title** — Spender / PortSpenderNote today: names used in code and UI before a canonical name is locked. Avoid: brand, product name.
- **Canonical name** — The one user-facing name that replaces PortSpenderNote and Spender everywhere it matters after the rename. Avoid: working title.
- **Tagline** — The sentence under the canonical name carrying what the name cannot: email in, ledger out, processed by a local LLM on your machine. Avoid: slogan, pitch.
- **Postledger** — Canonical name (Q7=A): post + ledger, encoding email in, ledger out; local-LLM claim lives in tagline and README. Avoid: PortSpenderNote, Spender.
- **Full sweep** — Rename scope Q9=B: canonical name replaces legacy names including Go module, DB default path, env examples, and internal strings. Avoid: reskin, user-facing rename.

Domain terms from `CONCEPTS.md` are unchanged and keep their meanings: Provisional account, Reconciliation, Spending cycle, Settled day, Net spending, Tag, Magic enrichment, Combine, Transfer, Email admission, Sender triage policy, Manual import.

## Why

The user's words: "i want to rename the project, update readme to list all the features available, how it works, redesign, redefine user persona, etc". Behind that one sentence sit four verified problems. First, the name is split and officially undecided: `package.json` and `README.md` say `PortSpenderNote`, the UI header, page title, assistant prompt, and `DESIGN.md` say `Spender`, and `PRODUCT.md` records the canonical name as an open question with an instruction not to invent brand claims until it is chosen. Second, the README does not do the job a README exists for: at 48 lines it is a pitch paragraph, a tech-stack list, and a P0–P3 TODO checklist, with no feature inventory, no setup instructions, no how-it-works explanation, and no statement of who the product is for. Third, the persona in `PRODUCT.md` is real but unordered — it does not say whose examples win when the Indonesian-bank reality and the developer-extensibility reality pull the docs and design in different directions. Fourth, the redesign question is open precisely because a complete design system already exists (`DESIGN.md`, Warm Bankbook): nobody has decided whether "redesign" means evolving that system or discarding it, nor which surfaces it should touch first.

## Locked decisions

Every `durable` question, in grill order. "Decision" is bold in its table. Axes are **UX** (user experience), **Correct** (technical correctness), **Risk** (what can go wrong / lock-in), **Cost** (recurring cost per run: money, tokens, latency). A dash means the axis was not rated.

### Q1 — Primary persona (answered A)

**Decision: keep the current persona — privacy-conscious self-hoster comfortable with Gmail + a local LLM, desktop-first, IDR-aware.**

| Option | UX | Correct | Risk | Cost |
|---|---|---|---|---|
| **A. Keep current persona** | mixed | good | good | good |
| B. Broaden to non-technical privacy users | good | poor | poor | poor |
| C. Narrow to Indonesian multi-bank power users | mixed | good | mixed | good |
| D. Developer/tinkerer first | poor | mixed | good | good |

Rejected: B promises cloud-tracker ease that Gmail OAuth plus a self-run local LLM cannot deliver without a wholesale onboarding change, so its Correct and Risk ratings collapse. C and D are real but are sub-personas of A (settled as secondary ordering in Q4), not replacements: as primaries they would misdescribe the setup the product actually requires. A's weakest axis is UX — setup friction stays and must be made legible rather than hidden.

### Q2 — Name direction (answered A)

**Decision: short, evocative, brandable — one or two syllables, meaning can emerge.**

| Option | UX | Correct | Risk | Cost |
|---|---|---|---|---|
| **A. Short/evocative/brandable** | – | – | – | – |
| B. Descriptive/literal | – | – | – | – |
| C. Formalise Spender lineage | – | – | – | – |
| D. Warm Bankbook metaphor | – | – | – | – |

Rejected: this was a Your-call question, so options were not rated. B ages into a feature description; C keeps a generic verb-noun that is hard to own; D risks sounding like stationery. The direction was cashed out concretely in Q5/Q7.

### Q3 — Grill deliverable (answered C)

**Decision: design doc plus drop-in README rewrite plus a rename/redesign implementation inventory — this document is that deliverable.**

| Option | UX | Correct | Risk | Cost |
|---|---|---|---|---|
| A. Design doc only | na | mixed | good | good |
| B. Doc + drop-in README | good | good | mixed | mixed |
| C. **B + implementation inventory** | good | good | good | poor |

Rejected: A under-delivers what was asked (an updated README, not a plan for one). B was the recommendation and lost only on scope: without the inventory, a full-sweep rename (Q9=B) has no tick-off list, so the inventory was added as a separate living checklist (Q15=B) at the price of the poor Cost rating — it is the largest artefact to maintain.

### Q4 — Secondary persona (answered A)

**Decision: Indonesian multi-bank/card user — many bank, wallet, and merchant emails needing triage, IDR formatting, and reconciliation examples comes second.**

| Option | UX | Correct | Risk | Cost |
|---|---|---|---|---|
| **A. Indonesian multi-bank user** | good | good | mixed | good |
| B. Developer/tinkerer | mixed | mixed | mixed | mixed |
| C. No secondary persona | mixed | good | good | good |

Rejected: B's country-pack and internals material is real but serves contributors, so it belongs under its own README heading, not the persona ordering. C wastes a verified advantage: IDR formatting and Indonesian bank/card/receipt patterns are first-class in the code today (single-file country packs, Indonesia built in). A's weakest axis is Risk in the "hard to undo" sense — leading with Indonesian examples narrows how global the repositioning feels.

### Q6 — Redesign ambition (answered A)

**Decision: evolve Warm Bankbook — keep tokens, type, and geometry; redesign density, hierarchy, and flows for the Q1 persona across all seven surfaces.**

| Option | UX | Correct | Risk | Cost |
|---|---|---|---|---|
| **A. Evolve Warm Bankbook** | good | good | good | mixed |
| B. Full overhaul from new identity | mixed | mixed | poor | poor |
| C. Rebrand reskin only | mixed | good | good | good |

Rejected: B discards token semantics that encode real meaning (Sage Cash wallets, Apricot Credit cards, soft destructive pills) and is hardest to undo; a new identity can also break dense-table legibility, which is where this persona lives. C is cheap but leaves known UX friction untouched. A's weakest axis is Cost: polishing seven surfaces against one token set is recurring visual-QA work.

### Q7 — Canonical name (answered A)

**Decision: Postledger (post + ledger), with the email-in/ledger-out tagline shape.**

| Option | UX | Correct | Risk | Cost |
|---|---|---|---|---|
| **A. Postledger** | – | – | – | – |
| B. Bookpost | – | – | – | – |
| C. Ledgerpost | – | – | – | – |
| D. Mailledger | – | – | – | – |

Rejected: Your-call, unrated. Bookpost is warmer/shorter but buries the ledger payoff; Ledgerpost says the same backwards with extra letters; Mailledger is the most literal and least distinctive. Availability of the name (domain, repo, app-store style collisions) was **not** verified in this grill — see Open threads.

### Q9 — Rename depth (answered B)

**Decision: full sweep — UI, README, `package.json`, Go module, DB default path, env examples, country schema title, assistant prompts, and internal strings all become `postledger`.**

| Option | UX | Correct | Risk | Cost |
|---|---|---|---|---|
| A. User-facing only | good | mixed | good | good |
| B. **Full sweep** | mixed | good | poor | poor |
| C. Split namespace (DB stays legacy) | good | good | good | mixed |

Rejected: C was the recommendation and lost on completeness — the user chose the clean sweep over the pragmatic split, accepting C's avoided risks deliberately. A was rejected because leaving `portspendernote` in the Go module and schema titles reads as an unfinished rename forever. B's poor Risk is concrete: module/import churn, and a default DB path change over a live ledger — which is why Q12's fresh-start rule exists.

### Q11 — Persona canonical home (answered A)

**Decision: `PRODUCT.md` is canonical for the redefined persona; the README summarises it in a "Who this is for" section and links back.**

| Option | UX | Correct | Risk | Cost |
|---|---|---|---|---|
| **A. PRODUCT.md canonical, README summarises** | good | good | good | good |
| B. README canonical | good | mixed | mixed | mixed |
| C. Duplicated in both | mixed | poor | poor | good |

Rejected: A is best or tied on every axis — `PRODUCT.md` already owns Users, Positioning, Brand Commitments, and the open name question that this rename closes, while README readers get the short version. B makes internal product docs depend on a public file. C guarantees the two copies drift.

### Q12 — Existing database under the full sweep (answered C)

**Decision: fresh-start only — the new default DB path starts an empty ledger; existing users keep their data by setting `DATABASE_PATH` to their legacy file themselves.**

| Option | UX | Correct | Risk | Cost |
|---|---|---|---|---|
| A. Automatic move on boot | good | mixed | poor | good |
| B. Manual documented move | mixed | good | good | good |
| C. **Fresh-start only** | poor | mixed | mixed | good |

Rejected: B was the recommendation (stop app, `db:backup`, rename, verify row counts) and lost: the user preferred no data-moving machinery or instructions at all over a safer-but-manual migration. A was rejected outright because auto-renaming a WAL-mode SQLite file at boot is the "could break" failure class existing migration plans gated against. C's poor UX is real and must be mitigated in the README's upgrade note (Appendix A): without `DATABASE_PATH`, an upgrading user sees an empty ledger.

### Q15 — Inventory home (answered B)

**Decision: a separate living checklist in `docs/postledger-rename-and-redesign-inventory.md` that the implementer ticks off; this doc links to it.**

| Option | UX | Correct | Risk | Cost |
|---|---|---|---|---|
| A. Appendix in design doc | mixed | good | good | good |
| B. **Separate living checklist in `docs/`** | good | good | good | mixed |
| C. Search recipes only | mixed | mixed | poor | good |

Rejected: A freezes the list at grill time. C misses occurrences in filenames, schema titles, and prompts that no single pattern catches. B's weakest axis is Cost — one more living file to maintain — bought back by tick-off executability.

### Q17 — Historical docs (answered A in send, option B text — see note)

**Decision: annotate, don't rewrite — living docs get the new name; dated plans/solutions keep history, with a rename note in the checklist. (The accepted answer recorded for Q17 is option B.)**

| Option | UX | Correct | Risk | Cost |
|---|---|---|---|---|
| A. Rewrite history | mixed | mixed | poor | poor |
| **B. Annotate, don't rewrite** | good | good | good | good |
| C. Leave history entirely | mixed | mixed | mixed | good |

Rejected: A falsifies dated evidence (plans and solutions record why the system looks as it does) at the highest churn cost — the hard-to-undo option in the wrong direction. C never tells a future reader the names changed. B is best on every axis; its only give-back is a reader meeting the old name in old docs, explained by the checklist note.

## Routine choices

- **Q5 (text) — name raw material:** ledger/bookkeeping root, but the positioning must also say email-in/ledger-out and local-LLM-driven. Implemented as: Postledger (ledger root) + tagline (email-in/ledger-out and local LLM) + README first paragraph.
- **Q8 (A) — README job:** hybrid landing + manual — pitch and persona, feature inventory by surface, how-it-works flow, then setup, architecture, and repo map. Appendix A is written to this shape.
- **Q10 (C) — tagline:** "A local-first ledger that turns Gmail receipts into reconciled spending, with a local LLM doing the typing."
- **Q13 (A) — redesign priority:** core loop first — dashboard `/`, then `/transactions`, then `/accounts` (provisional accounts and reconciliation); `/import`, `/categories`, `/settings`, `/assistant` follow on the same tokens.
- **Q14 (A) — README visuals:** one email-in-to-ledger-out pipeline diagram plus text now; no screenshots yet, with screenshot slots specified in the inventory for capture after the redesign.
- **Q16 (B) — brand mark:** post + ledger monogram (envelope/page hybrid) in the Ocean Slate container, replacing the wallet emblem.
- **Q18 (A) — slug rule:** `postledger` everywhere — folder, npm package, Go module, and the new DB filename `postledger.db` — one lowercase word per layer.

## Verified facts

Established by reading the repo during the grill, not by asking:

- **Name split:** `PortSpenderNote` in `package.json`, `README.md`, `go.mod` (`module portspendernote`), `countries/country.schema.json`, and `docs/**`; `Spender` in `components/app-shell.tsx`, `app/layout.tsx` (`Spender — Monthly Spending`), `lib/assistant/chat-helpers.ts` ("personal finance assistant for Spender Note"), and `DESIGN.md` ("Spender (Working Title)"). `PRODUCT.md` explicitly records the canonical name as undecided.
- **README today:** 48 lines — one-paragraph pitch, tech stack (Next.js 16, Go API routes, SQLite WAL via GORM, local OpenAI-compatible LLM defaulting to `llama.app` at `http://localhost:9931/v1`, Bun), dev at `http://127.0.0.1:3000`, and a P0–P3 TODO list. No features, setup, or how-it-works sections.
- **Surfaces (routes):** `/` monthly dashboard (net spending, charts, daily-average strip), `/transactions` (review/search/filter, duplicate merge, Combine, Magic enrichment, transfers via `components/transfer/`), `/accounts` (provisional accounts, confirm/merge, reconciliations, credit-card billing cycles per `CONCEPTS.md`), `/categories`, `/import` (manual JSON import), `/settings` (General, Gmail & Senders, Local LLM, country/timezone), `/assistant` (read-only local-LLM assistant).
- **Pipeline:** Gmail sync (`internal/syncrunner`, `internal/gmail`) → Email admission with Sender triage policy → local LLM extraction → transactions/provisional accounts → dashboard and reconciliation. Domain semantics in `CONCEPTS.md` (Net spending excludes transfers and credit-card payments; balances anchor on reconciliations).
- **Data:** SQLite WAL at `data/spender.db` by default; `DATABASE_PATH` overrides; `bun run db:backup` exists in `package.json`; `.env.example` documents `GOOGLE_CLIENT_ID/SECRET` and redirect `http://127.0.0.1:3000/api/gmail/callback`.
- **Country packs:** `countries/<CODE>.json` auto-discovered at startup, sole source for Settings pickers, LLM prompt rules, and billing-statement filters; Indonesia (`ID.json`) is the built-in example; strict fail-fast validation.
- **Design system:** `DESIGN.md` fully specifies Warm Bankbook — Ocean Slate primary, Sage Cash (wallets), Apricot Credit (credit cards), pill controls, Manrope/Inter/Geist Mono, 1152px desktop-first shell, flat hairline-ringed cards, light/dark parity.
- **Commands:** `bun run dev|build|start|typecheck|test|lint|audit|db:backup`, `bun run generate:types` (Go → TS contract). `bun run lint` runs eslint && fallow audit.
- **Historical artefacts:** `PortSpenderNote`/`Spender` throughout `docs/plans/*`, `docs/solutions/*`, and `docs/ideation/2026-11-24-user-data-learning-ideation.html` — old `spender.db` references in plans describe the then-live database and must not be silently rewritten (Q17).

## Risks

- **Q12=C data surprise (highest):** an upgrading user who does not set `DATABASE_PATH` boots to an empty `postledger.db` and may believe their ledger is gone. Mitigation is documentation only (Appendix A upgrade note + inventory step); there is no code safety net by decision.
- **Name collision unverified:** Postledger's availability (domain, GitHub org/repo, npm, existing products) was not checked in this grill. A collision found late reopens Q7.
- **Full-sweep breakage:** renaming the Go module and every internal string in one sweep can break imports, generated TS types, and test fixtures (e.g. `spender.db` in Go test fixtures). The inventory exists to make this tick-off-able and reviewable.
- **README staleness:** the hybrid README (Q8=A) makes many feature claims; every redesign phase (Q13 sequencing) can invalidate screenshots and surface descriptions. Screenshot slots are deliberately deferred until after the redesign (Q14=A).
- **Persona narrowing:** leading with Indonesian multi-bank examples (Q4=A) may undersell the product to the primary persona elsewhere; the README's persona section must keep the general self-hoster primary and Indonesia as the worked example.
- **Split-history confusion:** with Q17=B, searches for the old name will keep succeeding in `docs/plans` and `docs/solutions`; the checklist's rename note is the only bridge.

## Deferred

- **Post-Q12 database migration tooling:** deferred indefinitely by Q12=C; would reopen if upgrading-user data loss is observed in practice. Reopen trigger: any report of an "empty ledger after upgrade" that documentation did not prevent.
- **Screenshot capture:** deferred until the Q13 core-loop redesign lands (Q14=A). Reopen trigger: core-loop surfaces shipped.
- **Old README TODO list disposition:** the P0–P3 checklist in the current README is not carried into Appendix A (several items are done, several are stale relative to shipped components such as transfers). Where the unfinished items (merge suggestions, scheduled transactions, customizable tracking cycle, per-sender fair batching) should live next is deferred to the implementer; nothing in this grill answers for them.

## Open threads

- **Postledger availability:** domain, npm, GitHub, and trademark-adjacent collision checks are outstanding; Q7 is only settled as a preference, not as a cleared name.
- **Q17 record:** the send accepted Q17's recommendation (option B, annotate-don't-rewrite); the raw send action was recorded as an accept, so this doc states the option-B decision explicitly rather than relying on the letter alone.
- **Brand mark execution:** Q16 picks the monogram direction (post + ledger hybrid); glyph design, favicon set, and header treatment are unspecified and belong to the redesign implementation, ideally reviewed against the real app shell.
- **Roadmap home:** where the old TODO items go after the README rewrite (see Deferred) has no owner yet.

---

## Appendix A — Drop-in README rewrite (Q3=C, Q8=A)

The text between the markers is the complete replacement `README.md`. It is written for the canonical name and the new DB default, including the Q12=C upgrade note.

<!-- BEGIN DROP-IN README -->

# Postledger

**A local-first ledger that turns Gmail receipts into reconciled spending, with a local LLM doing the typing.**

Postledger watches the bank, card, wallet, and merchant emails you already receive, extracts structured transactions with a language model running **on your own machine**, and keeps the whole ledger in a local SQLite database. No bank credentials handed to an aggregator, no financial email forwarded to a cloud server, no manual entry for every purchase — and nothing leaves your machine.

## Who this is for

Privacy-conscious self-hosters who receive transaction emails from their bank, cards, and merchants, and want a monthly spending picture they can trust without giving a third-party service their inbox. You need to be comfortable with two one-time setups: connecting Gmail (OAuth) and running a local OpenAI-compatible LLM server. The worked example throughout is Indonesia — IDR formatting, Indonesian bank/card email patterns, and transfer-heavy multi-account ledgers are first-class — but the concepts generalise to any country you describe in a country file (see [Country packs](#country-packs)). The full persona and product principles live in [`PRODUCT.md`](PRODUCT.md).

## Features

**Monthly dashboard (`/`)**
- Net spending for the current spending cycle (expenses minus income; transfers and credit-card payments excluded), with category breakdowns, charts, and a daily-average strip.
- Multi-currency amounts with correct ISO 4217 formatting, including IDR.

**Transactions (`/transactions`)**
- Review, search, and filter every extracted transaction; inspect the source email behind any record.
- Merge duplicate emails for the same purchase, or **Combine** related charges into one transaction with a summed amount.
- **Magic enrichment:** the local LLM suggests corrected fields from the source email and fills a draft for your review before anything is saved.
- Mark movements between accounts as **Transfers** so balances update on both sides without polluting net spending.
- Manual entry and editing when an email got something wrong.

**Accounts (`/accounts`)**
- Cash, bank, wallet, and credit-card accounts with live balances computed from reconciliation anchors plus later transactions.
- **Provisional accounts:** extraction auto-creates an account when a payment hint matches nothing existing; you confirm it or merge it into a real account, moving its transactions, identifiers, senders, and reconciliations with it.
- **Reconciliation:** record an account's actual balance at a point in time (including credit-card statement cut-off dates) and trust every balance after it.
- Pastel account tinting at a glance: sage for wallets/bank, apricot for credit cards.

**Categories & tags (`/categories`)**
- A personal category library and reusable tags; Magic enrichment can propose tags, and saving applies the ones you keep.

**Import (`/import`)**
- Manual import: paste or upload structured transaction JSON directly into the ledger, outside Gmail sync.

**Email admission & triage**
- Incoming mail is screened before extraction: billing statements and known no-op templates are filtered by per-sender triage policies; extracted mail becomes a transaction, a skipped draft, or an ignored item you can later promote.
- Skipped and ignored emails stay inspectable instead of vanishing.

**Assistant (`/assistant`)**
- A strictly read-only local-LLM assistant that answers questions over your ledger ("what drove spending this cycle?", category usage, transaction lookups) using the same local model — it cannot write.

**Settings (`/settings`)**
- Tabbed settings: General (country, timezone, currency), Gmail & Senders (connection, sync batching, per-sender policies), and Local LLM (endpoint URL and live model picker).

## How it works

```
Gmail inbox ──► Email admission ──► Local LLM extraction ──► Review & triage ──► Ledger (SQLite)
                (triage policies)    (your machine only)     (merge / combine /   (reconciliations,
                                       GGUF via OpenAI-       confirm accounts)    net spending)
                                       compatible API)
```

1. **Sync.** Postledger polls your Gmail for bank alerts, card charges, wallet notifications, order confirmations, and receipts from the senders you configure, in batches (`sync_batch_limit`, default 50), with incremental progress saved as it goes.
2. **Admission.** Each message is screened before any model sees it: sender triage policies match subject patterns and body cues to drop billing statements and template noise, deciding whether a message becomes a transaction, a skipped draft, or an ignored item.
3. **Extraction.** Admitted mail goes to your local OpenAI-compatible LLM server (by default a GGUF model served at `http://localhost:9931/v1`, e.g. via llama.app). The model returns structured fields — amount, currency, date/time, account hint, category, kind — which are normalised into exact minor-unit amounts. Fetching and extraction pipeline concurrently, so a large backfill does not stall on one slow email.
4. **Accounts.** If the extracted account hint matches nothing, a **provisional account** is created and waits for you to confirm or merge it. Balances are never guessed: they are computed from your latest **reconciliation** anchor plus transactions after it.
5. **Review.** Duplicates of one purchase across several emails are merged; instalments of one charge are **Combined**; Magic enrichment re-reads source mail to draft corrections you approve. Transfers update both accounts and are excluded from net spending.
6. **Dashboard.** The monthly view aggregates the cycle in your configured timezone — net spending, income, category mix — over the same local database. The read-only assistant answers follow-up questions against the same ledger.

Everything runs locally: extraction against your endpoint, storage in SQLite (WAL mode), no analytics, no cloud calls.

## Quick start

**Prerequisites**

- [Bun](https://bun.sh) (runtime and package manager) and Go (the API layer and type generator are Go; see Architecture).
- A Gmail account with API access, and a desktop OAuth client (below).
- A local OpenAI-compatible LLM server (below).

**1. Configure environment**

Copy `.env.example` to `.env.local` and fill in:

```
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=http://127.0.0.1:3000/api/gmail/callback
# Optional: DATABASE_PATH=data/postledger.db  (default shown)
```

Create the OAuth client as a **Desktop app** in Google Cloud Console and enable the Gmail API.

**2. Point Postledger at your local LLM**

Start any OpenAI-compatible local server (the default expectation is `llama.app` serving a GGUF model at `http://localhost:9931/v1`) with a model you are happy extracting structured JSON from. You can change the endpoint and pick the model live in **Settings → Local LLM**; no restart and no cloud key involved.

**3. Run**

```sh
bun install
bun run dev        # http://127.0.0.1:3000
```

Then open Settings → Gmail & Senders, connect Gmail, add your senders, press **Sync now**, and review what arrived under Transactions.

**Upgrading from the pre-rename release?** The renamed app defaults to a new database file (`data/postledger.db`) and deliberately does not move your old one: start the new version with `DATABASE_PATH=data/spender.db` (your previous file) to keep your existing ledger, or simply continue with a fresh ledger. Back up first with `bun run db:backup`.

## Country packs

Every supported country is one JSON file in `countries/` (Indonesia ships built in as `ID.json`). Dropping in a new file — currency, timezones, LLM prompt rules, billing-statement filter phrases — registers that country in Settings and in the extraction prompt with **zero code changes**; startup validation fails fast with the file and field named. See [`countries/README.md`](countries/README.md).

## Architecture

- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui + Base UI, TanStack Query.
- **Backend:** Go API routes under `app/api/` delegating to `internal/` (`syncrunner` Gmail pipeline, `gmail`, `llm`, `domain`, `db`) — the Go → TypeScript contract is generated (`bun run generate:types`).
- **Database:** local SQLite (WAL mode) via GORM at `data/postledger.db` by default; override with `DATABASE_PATH`. Back up with `bun run db:backup`.
- **Extraction:** direct calls to your OpenAI-compatible local LLM endpoint; temperature-0 structured extraction with prompt caching where supported.

Development: `bun run dev | build | start | typecheck | test | lint` (lint also runs a fallow audit). Domain vocabulary lives in [`CONCEPTS.md`](CONCEPTS.md); the design system in [`DESIGN.md`](DESIGN.md); product principles in [`PRODUCT.md`](PRODUCT.md).

<!-- END DROP-IN README -->

## Appendix B — Implementation inventory pointer

The living, tick-off inventory required by Q3=C and homed by Q15=B is [`docs/postledger-rename-and-redesign-inventory.md`](postledger-rename-and-redesign-inventory.md). It covers every verified touchpoint group (package/module identity, UI strings, DB default path and the Q12=C fresh-start rule, env examples, country schema, assistant prompts, redesign surface sequencing from Q13, README swap-in from Appendix A, and the Q17=B historical-docs annotation), with search recipes for legacy names.
