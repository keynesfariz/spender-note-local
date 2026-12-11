
# CashNote

**A local-first ledger that turns Gmail receipts into reconciled spending, with a local LLM doing the typing.**

CashNote watches the bank, card, wallet, and merchant emails you already receive, extracts structured transactions with a language model running **on your own machine**, and keeps the whole ledger in a local SQLite database. No bank credentials handed to an aggregator, no financial email forwarded to a cloud server, no manual entry for every purchase — and nothing leaves your machine.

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

1. **Sync.** CashNote polls your Gmail for bank alerts, card charges, wallet notifications, order confirmations, and receipts from the senders you configure, in batches (`sync_batch_limit`, default 50), with incremental progress saved as it goes.
2. **Admission.** Each message is screened before any model sees it: sender triage policies match subject patterns and body cues to drop billing statements and template noise, deciding whether a message becomes a transaction, a skipped draft, or an ignored item.
3. **Extraction.** Admitted mail goes to your local OpenAI-compatible LLM server (by default a GGUF model served at `http://localhost:9931/v1`, e.g. via llama.app). The model returns structured fields — amount, currency, date/time, account hint, category, kind — which are normalised into exact minor-unit amounts. Fetching and extraction pipeline concurrently, so a large backfill does not stall on one slow email.
4. **Accounts.** If the extracted account hint matches nothing, a **provisional account** is created and waits for you to confirm or merge it. Balances are never guessed: they are computed from your latest **reconciliation** anchor plus transactions after it.
5. **Review.** Duplicates of one purchase across several emails are merged; instalments of one charge are **Combined**; Magic enrichment re-reads source mail to draft corrections you approve. Transfers update both accounts and are excluded from net spending.
6. **Dashboard.** The monthly view aggregates the cycle in your configured timezone — net spending, income, category mix — over the same local database. The read-only assistant answers follow-up questions against the same ledger.

Everything runs locally: extraction against your endpoint, storage in SQLite (WAL mode), no analytics, no cloud calls.

## Quick start

**Prerequisites**

- [Bun](https://bun.sh) (runtime and package manager) and Go (the API layer and type generator are Go; see Architecture).
- The `sqlite3` CLI (used by `bun run db:backup`; macOS ships it, other desktops may need to install it).
- A Gmail account with API access, and a desktop OAuth client (below).
- A local OpenAI-compatible LLM server (below).

**1. Configure environment**

Copy `.env.example` to `.env.local` and fill in:

```
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=http://127.0.0.1:3000/api/gmail/callback
# Optional: DATABASE_PATH=data/cashnote.db  (default shown)
```

Create the OAuth client as a **Desktop app** in Google Cloud Console and enable the Gmail API.

**2. Point CashNote at your local LLM**

Start any OpenAI-compatible local server (the default expectation is `llama.app` serving a GGUF model at `http://localhost:9931/v1`) with a model you are happy extracting structured JSON from. You can change the endpoint and pick the model live in **Settings → Local LLM**; no restart and no cloud key involved.

**3. Run**

```sh
bun install
bun run dev        # http://127.0.0.1:3000
```

Then open Settings → Gmail & Senders, connect Gmail, add your senders, press **Sync now**, and review what arrived under Transactions.

**Upgrading from the pre-rename release?** Do this in order: stop the app, run `bun run db:backup` (this must happen *before* upgrading — after the new version has booted even once, `db:backup` targets the new empty database instead), then upgrade, and put `DATABASE_PATH=data/spender.db` in `.env.local` (not just in your shell, which only applies to one boot) to keep your existing ledger. The renamed app defaults to a new database file (`data/cashnote.db`) and deliberately does not move your old one; on first boot it warns if a pre-rename `data/spender.db` still sits beside the new file. Note that a fresh database resets more than transactions: the Gmail connection, configured senders and triage policies, country/timezone/currency, and LLM endpoint/model all start from defaults, and re-syncing re-extracts history through your local LLM. Schema stamps are path-agnostic, so either database file works under either version via `DATABASE_PATH` — see [Rolling back](#rolling-back).

## Rolling back

Rolling back is a code revert paired with whichever stamped database file holds the data you want — filenames do not matter to the schema, only the stamp inside the file. If the new `data/cashnote.db` accumulated transactions before you revert, preserve it first (stop the app, back it up), then point the reverted version at it explicitly with `DATABASE_PATH=data/cashnote.db` in `.env.local`; otherwise the old default silently re-opens `data/spender.db`. Never copy a live `.db` file on its own while the app has run: stop the app and back up with `bun run db:backup` (which is WAL-safe), then copy the backup file.

## Country packs

Every supported country is one JSON file in `countries/` (Indonesia ships built in as `ID.json`). Dropping in a new file — currency, timezones, LLM prompt rules, billing-statement filter phrases — registers that country in Settings and in the extraction prompt with **zero code changes**; startup validation fails fast with the file and field named. See [`countries/README.md`](countries/README.md).

## Architecture

- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui + Base UI, TanStack Query.
- **Backend:** Go API routes under `app/api/` delegating to `internal/` (`syncrunner` Gmail pipeline, `gmail`, `llm`, `domain`, `db`) — the Go → TypeScript contract is generated (`bun run generate:types`).
- **Database:** local SQLite (WAL mode) via GORM at `data/cashnote.db` by default; override with `DATABASE_PATH`. Back up with `bun run db:backup`.
- **Extraction:** direct calls to your OpenAI-compatible local LLM endpoint; temperature-0 structured extraction with prompt caching where supported.

Development: `bun run dev | build | start | typecheck | test | lint` (lint also runs a fallow audit). Domain vocabulary lives in [`CONCEPTS.md`](CONCEPTS.md); the design system in [`DESIGN.md`](DESIGN.md); product principles in [`PRODUCT.md`](PRODUCT.md).
