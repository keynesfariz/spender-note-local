# CashNote Rename & Redesign Inventory

Supersedes the Postledger name decided in the grill doc [`rename-reposition-and-redesign-design.md`](rename-reposition-and-redesign-design.md); the user renamed the product to CashNote at planning. Availability evidence (U1, 2026-12-11): npm registry returns 404 for `cashnote` (name is free); `cashnote.com` is long-registered but this plan purchases no domain; GitHub API was unreachable from the execution sandbox, so owner/repo collision remains unverified until any remote rename in U8. Stale worktrees `.worktrees/monthly-dashboard-summary` and `.worktrees/tag-filtered-transactions` are frozen and excluded from all sweep greps.

Living checklist for the full-sweep rename (Q9=B), fresh-start database rule (Q12=C), core-loop-first redesign (Q13=A), and README swap-in, decided in [`rename-reposition-and-redesign-design.md`](rename-reposition-and-redesign-design.md). Tick items off as they land; do not rewrite dated history (Q17=B) — annotate it here.

Slug rule (Q18=A): `cashnote` everywhere — repo folder, npm package, Go module, DB filename `cashnote.db`. Tagline (Q10=C): "A local-first ledger that turns Gmail receipts into reconciled spending, with a local LLM doing the typing." Brand mark (Q16=B): post + ledger monogram in the Ocean Slate container.

## 1. Identity layers

- [ ] Repo folder `spender-note-local` → `cashnote` (update any absolute paths in local tooling, grill sessions, and editor configs afterwards).
- [ ] After the folder rename, run `git worktree repair` for both frozen worktrees and verify `git worktree list` shows both paths clean (their gitdir registrations carry absolute paths).
- [x] `package.json` `name: PortSpenderNote` → `cashnote`; check `db:backup` default path (see §3).
- [x] `go.mod` `module portspendernote` → `cashnote`; fix all Go imports; re-run `bun run generate:types` and commit regenerated TS contract types.
- [x] `countries/country.schema.json` title `PortSpenderNote Country Configuration` → CashNote.
- [x] `countries/README.md` prose references.
- [x] Root `README.md` replaced wholesale with Appendix A of the design doc (verify every feature claim against live surfaces first; delete the P0–P3 TODO list — disposition of unfinished items is an open thread in the design doc).
- [x] `PRODUCT.md`: close the "canonical name undecided" open question; rewrite Users/Positioning/Brand Commitments for CashNote; persona is canonical here (Q11=A), README summarises.
- [x] `DESIGN.md`: front-matter `name: Spender (Working Title)` → CashNote; replace wallet-emblem brand-mark description with the post + ledger monogram (Q16=B); token system itself unchanged (Q6=A).

## 2. User-facing strings

- [x] `components/app-shell.tsx` header wordmark `Spender` → `CashNote` + new monogram.
- [x] `app/layout.tsx` title `Spender — Monthly Spending` → tagline-bearing CashNote title.
- [x] `lib/assistant/chat-helpers.ts` system prompt "…assistant for Spender Note" → CashNote.
- [x] `components/settings/gmail-connection-card.tsx` "Spender will stop syncing…" copy.
- [x] `app/favicon.ico` and any logo assets → monogram set (full size + favicon).
- [x] Search sweep for remaining `Spender` / `SpenderNote` / `PortSpenderNote` / `portspendernote` in app, components, lib, internal, hooks, stores (recipes in §6).

## 3. Database path (Q9=B full sweep + Q12=C fresh-start)

- [x] Default DB path `data/spender.db` → `data/cashnote.db` in `internal/db` defaults, `package.json` `db:backup`, `.env.example` comments.
- [x] **No automatic move, no rename instructions machinery** (Q12=C): the new default starts an empty ledger. README upgrade note (already in Appendix A) must ship in the same change: existing users set `DATABASE_PATH=data/spender.db` to keep their ledger.
- [x] Go test fixtures using `spender.db` filenames (`internal/domain/sql_bench_fixture_test.go` etc.) → fixture-local names; these are throwaway, not the live-path rule.
- [x] Bench knob renamed `SPENDER_SQL_BENCH_JSON` → `CASHNOTE_SQL_BENCH_JSON`; scripts using the old name must update.
- [x] Verify with a fresh DB boot + `bun run db:backup` that backup naming follows the new default.

## 4. Redesign (Q6=A evolve Warm Bankbook, Q13=A sequence)

Tokens, type scale, pill geometry, and account tinting stay. Work in this order:

- [x] Phase 1 — Dashboard `/`: hierarchy and density for net-spending scan; keep Ocean Slate/Sage/Apricot semantics.
- [x] Phase 1 — Transactions `/transactions`: dense ledger scan, merge/combine flows, Magic enrichment draft states.
- [x] Phase 2 — Accounts `/accounts`: provisional confirm/merge, reconciliation anchors, billing-cycle views.
- [x] Phase 3 — Episodic surfaces on the same tokens: `/import`, `/categories`, `/settings`, `/assistant`.
- [ ] Light/dark parity check per surface (existing DESIGN.md rule) — pending browser sign-off in §9; fallow audit clean per phase.

## 5. README visuals (Q14=A)

- [x] Add the email-in → admission → local-LLM extraction → review → ledger pipeline diagram (described in Appendix A) as a committed diagram asset.
- [ ] Reserve screenshot slots in the README for dashboard, transactions, accounts — capture only after Phase 1–2 redesign lands; do not ship pre-redesign screenshots under the new name.

## 6. Search recipes (verification, not the inventory itself)

Run each and confirm zero hits outside the exclusions in §7:

- `rg -i "PortSpenderNote|portspendernote|SpenderNote|spender-note" app components internal lib hooks stores countries *.md *.json *.example`
- `rg "spender\.db" app components internal lib hooks stores countries package.json .env.example` (live-path defaults; test fixtures handled in §3)
- `rg "\bSpender\b" app components lib` (UI strings; `DESIGN.md`/`PRODUCT.md` rewritten in §1 first)

## 7. Historical docs — annotate, don't rewrite (Q17=B)

- [x] Leave `docs/plans/**`, `docs/solutions/**`, and `docs/ideation/**` untouched, including their `PortSpenderNote` / `spender.db` references.
- [x] This file is the annotation: legacy names in dated artefacts refer to the pre-rename project now called CashNote; `spender.db` there means the database now defaulting to `cashnote.db`.
- [x] New docs/plans written after the rename use CashNote from the start.

## 8. Verification before shipping the rename

- [x] `bun run typecheck`, `bun test`, Go tests/vet for touched packages, `bun run lint` (includes fallow audit) all pass.
- [x] Boot against a fresh `cashnote.db` and against `DATABASE_PATH=data/spender.db` (legacy file) — both reach the dashboard.
- [ ] Name-availability check for CashNote (domain/npm/GitHub) — outstanding open thread from the design doc; resolve before making the rename public.

## 9. Redesign hierarchy targets and manual QA checklist

Targets (U5/U6): Dashboard — 1st net-spending amount, 2nd expense/income/card-payment totals, 3rd breakdowns and charts. Transactions — 1st amount with merchant/note, 2nd date and account, 3rd badges/tags. Accounts — 1st live balance, 2nd account name/type, 3rd provisional and reconciliation actions. Episodic surfaces inherit the phase-1 contracts.

Manual QA per surface (recorded; visual sign-off pending — no browser harness in the execution environment, verify in a real browser before release): populated, empty, loading-skeleton, query-error, dialog/drawer states × light/dark same-screen compare; narrow viewport below the 48rem transaction-tabs breakpoint and small-screen header; keyboard focus-visible rings and current-page nav treatment.

- [ ] Dashboard QA rows signed off
- [ ] Transactions QA rows signed off
- [ ] Accounts QA rows signed off
- [ ] Import/categories/settings/assistant QA rows signed off
