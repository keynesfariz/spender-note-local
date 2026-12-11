# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: privacy-conscious individuals running an open-source, self-hosted personal spending tracker locally on their own machine. They receive transaction, card, and receipt emails from banks and merchants, want automated monthly visibility into where their money goes, and need to review, categorize, merge, and reconcile transactions without handing over bank credentials or financial emails to third-party cloud services. They are comfortable with two one-time setups: connecting Gmail via OAuth and running a local OpenAI-compatible LLM server.

Secondary: Indonesian multi-bank/card users whose ledgers are dense with bank, wallet, and merchant emails — IDR formatting, Indonesian bank/card email patterns, and transfer-heavy multi-account reconciliation are first-class, and README examples are written for them first.

## Product Purpose

Automate personal spending tracking from existing bank, card, and receipt emails while keeping both the transaction ledger and LLM extraction completely local. Success means a user can sync Gmail, review and clean up extracted transactions (including provisional accounts, merges/combines, categories, and tags), and trust their monthly net-spending dashboard and account balances without manual entry for every purchase.

## Positioning

CashNote — "A local-first ledger that turns Gmail receipts into reconciled spending, with a local LLM doing the typing." Unlike cloud expense trackers that require bank-login aggregators or forward financial emails to third-party servers, and unlike manual-entry apps that create daily logging friction, this tool pairs Gmail email ingestion with a local OpenAI-compatible GGUF LLM (defaulting to `llama.app`) and a local SQLite database (`data/cashnote.db` by default; pre-rename ledgers remain reachable via `DATABASE_PATH=data/spender.db`)—delivering automated extraction with strict local-only privacy.

## Operating Context

- **Desktop-first local browser workflow:** Accessed locally in a desktop browser (`http://127.0.0.1:3000` by default); mobile and narrow viewports are secondary.
- **Core workflows & surfaces:** Monthly spending dashboard (`/`), transaction review/search/filtering and duplicate merge or Combine (`/transactions`), account management and provisional-account confirmation/merging (`/accounts`), category management (`/categories`), email import and admission (`/import`), a read-only local-LLM assistant (`/assistant`), and tabbed settings for General, Gmail & Senders, and Local LLM (`/settings`).
- **Regional & currency reality:** Must handle multi-currency amounts, Indonesian Rupiah (IDR) formatting, and local bank/card email patterns accurately. Country behavior is data-driven via single-file country packs (`countries/<CODE>.json`, Indonesia built in).

## Capabilities and Constraints

- **Strict local-only privacy:** No external analytics, no cloud LLM calls, and no third-party bank aggregators. All extraction runs against a user-configured local LLM endpoint and all data stays in local SQLite (WAL mode).
- **Domain vocabulary (`CONCEPTS.md`):** Preserves established terms and semantics for **Tag**, **Magic enrichment**, **Combine**, **Spending cycle**, **Net spending**, and **Email admission**.
- **Provisional accounts & reconciliation:** Extraction can auto-create provisional accounts (`status = 'provisional'`) that users later confirm or merge into existing accounts.
- **Rename continuity:** The default database path changed to `data/cashnote.db` in the rename to CashNote. No file is moved automatically; upgrading users set `DATABASE_PATH=data/spender.db` in `.env.local` to keep their ledger, and first boot warns when a legacy file sits beside the new empty database.

## Brand Commitments

- **Name:** CashNote (slug `cashnote` everywhere: repo, package, Go module, database filename). Tagline: "A local-first ledger that turns Gmail receipts into reconciled spending, with a local LLM doing the typing."
- **Mark:** Envelope/page monogram in the Ocean Slate container (`components/brand-mark.tsx`), replacing the former wallet emblem. Account-type wallet iconography is domain vocabulary and unrelated to the brand mark.

## Evidence on Hand

- Working local web application (`app/`, `components/`, `internal/`) with Go API routes, SQLite ledger, Gmail sync runner, and local LLM extraction pipeline.
- Domain glossary in [CONCEPTS.md](CONCEPTS.md) and the user-facing feature/setup documentation in [README.md](README.md).
- **Absences not to fabricate:** No external customer testimonials, press, benchmarks, pricing tiers, or cloud-hosting claims exist.

## Product Principles

1. **Local-first privacy is non-negotiable:** Every feature, sync, and enrichment flow must keep financial data and inference on the user's machine.
2. **Automate the tedious, keep the human in control:** Extract and draft automatically (Magic enrichment, provisional accounts, email admission), but let users review, confirm, merge, or combine before treating records as final.
3. **Accuracy over guesswork in money math:** Preserve exact minor-unit amounts, multi-currency and IDR formatting, and clear net-spending rules (excluding transfers and credit card payments).
4. **Built for desktop-first financial review:** Optimize for scanning dense ledgers, reconciling accounts, and managing rules comfortably on a desktop screen.
