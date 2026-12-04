# Backend Error Modeling & Pipeline Deduplication

## Problem Statement

The Go backend currently mixes 126 raw `errors.New(...)` calls (in transaction mutations, accounts, and settings) with typed domain errors (`ValidationError`, `NotFoundError`, `ConflictError`) used in triage and email admission. This prevents HTTP handlers from reliably mapping domain failures to 400/404/409 status codes without fragile string matching. In addition, the email admission and LLM normalization pipelines duplicate multi-step persistence and result-construction logic, pass a 12-field parameter struct mirroring an existing DB model, and assemble dynamic `UPDATE` SQL via manual string concatenation.

## Solution

Standardize all domain-layer validation, not-found, and conflict errors on the existing typed error structs; deduplicate the email screening and LLM normalization branches; simplify admission parameter passing; and replace ad-hoc dynamic SQL string concatenation with a clean, bounded update helper.

## User Stories

1. As a backend engineer, I want all validation, not-found, and conflict errors in transaction mutations, accounts, and settings to return typed domain errors (`ValidationError`, `NotFoundError`, `ConflictError`), so that HTTP handlers map status codes via `errors.As` instead of string matching.
2. As an API consumer (frontend client), I want invalid inputs, missing records, and conflicting operations (such as invalid Combine attempts) to consistently return 400, 404, or 409 HTTP status codes with clear messages, so that client error handling is predictable.
3. As a backend engineer, I want `CreateManualTransaction`, `UpdateTransaction`, and `CombineTransactions` decomposed so input validation, tag resolution, and persistence are clearly separated, so that mutation rules are easy to audit and extend.
4. As a user combining transactions or saving manual edits with tags, I want existing and newly created library tags to resolve identically and invalid Combine requests to fail cleanly without partial writes, so that my ledger stays consistent.
5. As a backend engineer, I want `ScreenPendingEmail` to share a single helper for replacing email extraction records, updating raw email status, and invoking the skipped callback, so that both screening branches cannot drift out of sync.
6. As a backend engineer, I want `AdmitLLMExtraction` to accept the existing extraction model (or a minimal focused input) instead of a 12-field redundant parameter struct, so that adding an extracted field does not require shotgun edits across parameter structs.
7. As a backend engineer, I want `RecomputeTransactionFromSources` to use a structured, safe update builder instead of manual `setClauses` string concatenation, so that dynamic column updates are easier to read and audit.
8. As a backend engineer, I want `NormalizeExtractedResult` in the LLM package to share currency resolution, zero-decimal recovery, datetime parsing, merchant trimming, and result construction across both `non_transaction` and transaction branches, so that normalization fixes apply uniformly to every email.
9. As a user syncing bank emails, I want both transaction and non-transaction extractions to normalize currencies, timestamps, and merchant names consistently, so that skipped drafts and admitted transactions display accurate details.

## Implementation Decisions

- **Typed domain errors:** Replace raw `errors.New(...)` calls in `internal/domain` (starting with transaction mutations, accounts, and settings) with `&ValidationError{}`, `&NotFoundError{}`, or `&ConflictError{}` where appropriate. Verify that the HTTP boundary (`internal/httpx`) maps all three error types consistently to 400, 404, and 409 without relying on error message substrings.
- **Mutation decomposition:** Extract shared validation and tag-resolution helpers used by `CreateManualTransaction`, `UpdateTransaction`, and `CombineTransactions` so each mutation function stays concise and focused on its transaction boundary.
- **Email screening deduplication:** Extract a single transactional helper in email admission that handles `ReplaceEmailExtraction`, `RawEmail` status update, and `onSkipped` notification, called by both branches of `ScreenPendingEmail`.
- **Admission parameter simplification:** Replace the 12-field `admitTransactionParams` data clump with the existing extraction struct plus only the truly orthogonal admission parameters.
- **Structured dynamic updates:** Replace manual `setClauses` string concatenation in `RecomputeTransactionFromSources` with a small, explicit column-update helper that keeps SQL generation localized and clear.
- **LLM normalization deduplication:** Factor out the shared field-normalization step in `NormalizeExtractedResult` so the `non_transaction` and transaction branches only diverge on fields that genuinely differ.

## Testing Decisions

- **What makes a good test:** Assert externally observable HTTP status codes, domain error types (via `errors.As`), persisted database state, and normalized extraction outputs—never internal helper call order or SQL string formatting.
- **Modules to test:** HTTP error-mapping boundary (`internal/httpx`), domain transaction mutations/accounts/settings, domain email admission and extraction recomputation, and LLM extraction normalization.
- **Prior art:** Build on existing tests in `internal/httpx/route_test.go`, `internal/domain/transactions_test.go`, `internal/domain/email_admission_test.go`, `internal/domain/extraction_test.go`, and `internal/llm/extract_test.go`.

## Out of Scope

- Changing user-facing error message wording where frontend tests or UI flows depend on specific text.
- Introducing an ORM or replacing `database/sql` across the repository.
- Splitting `triage.go`, `transactions.go`, or `syncrunner/runner.go` (covered in the sibling backend monolith decomposition spec).

## Further Notes

- Audit `internal/httpx` route handlers alongside the domain error migration to ensure no handler still inspects error strings to decide HTTP status codes.
