---
title: Next.js experimental.goRoutes dynamic [id] directories break root go test ./..., go vet, and go mod tidy
date: 2026-11-23
last_updated: 2026-12-15
category: workflow-issues
module: Next.js goRoutes & Go Toolchain
problem_type: workflow_issue
component: development_workflow
severity: medium
applies_when:
  - "Running Go tests or static analysis in a Next.js repository configured with `experimental: { goRoutes: true }`"
  - "Running `go mod tidy` at the repository root of such a repository"
  - "Adding or modifying Go API route handlers under dynamic App Router segments such as `app/api/categories/[id]/route.go` or `app/api/accounts/[id]/route.go`"
tags: [nextjs-goroutes, go-test, go-vet, go-mod-tidy, dynamic-routes, app-router, tooling]
---

# Next.js experimental.goRoutes dynamic [id] directories break root go test ./..., multi-file go vet, and go mod tidy

## Context

In this repo (module `cashnote`), `next.config.ts` enables `experimental: { goRoutes: true }`, with Go API route handlers placed inside Next.js App Router directories (`app/api/**/route.go`), including dynamic `[id]` segment directories (`app/api/accounts/[id]/route.go`, `app/api/accounts/[id]/confirm/route.go`, `app/api/accounts/[id]/reconciliations/route.go`, `app/api/categories/[id]/route.go`, `app/api/senders/[id]/route.go`, `app/api/tags/[id]/route.go`, `app/api/transactions/[id]/route.go`, `app/api/transactions/[id]/split/route.go`, and more — 14 bracketed route directories in total under `app/api/**/[param]/**/route.go`: the 8 listed above plus `app/api/assistant/threads/[id]/route.go`, `app/api/assistant/threads/[id]/messages/route.go`, `app/api/triage/ignored/[emailId]/route.go`, `app/api/triage/ignored/[emailId]/promote/route.go`, `app/api/triage/policies/[id]/route.go`, and `app/api/triage/skipped/[emailId]/route.go`).

When verifying Go changes across the repository, three standard Go CLI invocation patterns fail:

1. **Root wildcard expansion (`go test ./...` or `go vet ./...`):**

   ```text
   malformed import path "cashnote/app/api/accounts/[id]": invalid char '['
   FAIL	cashnote/app/api/accounts/[id] [setup failed]
   ```

   The Go toolchain expands `./...` across every directory containing `.go` files (including `app/api/` and vendored `node_modules/` packages) and validates each directory's module-relative import path. Because square brackets (`[` and `]`) are illegal in Go import paths, every bracketed route directory fails package setup (`[setup failed]`) and causes the overall command to fail.

2. **Multi-directory file list (`go vet app/api/categories/route.go 'app/api/categories/[id]/route.go'`):**
   ```text
   named files must all be in one directory; have app/api/categories and app/api/categories/[id]
   ```
   Passing `.go` file paths to `go vet` bypasses import-path validation, but `go vet` treats all positional `.go` file arguments in a single invocation as belonging to one Go package in one directory. (Passing a bracketed directory path like `./app/api/categories/[id]` fails with the same `invalid char '['` import-path error.)

3. **Root module tidy (`go mod tidy`):**
   ```text
   go: cashnote/app/api/assistant/threads/[id]/messages: malformed import path "cashnote/app/api/assistant/threads/[id]/messages": invalid char '['
   ```
   `go mod tidy` loads every package in the main module, so it validates the same bracketed import paths and aborts (exit 1) without writing `go.mod`/`go.sum`. Route handlers import only the standard library and this module's own `internal/...` packages, so nothing they need is reachable only through the bracketed directories.

## Guidance

1. **Scope `./...` to standard Go package trees (`internal/` and `cmd/`):**
   Run unit and integration tests against the non-App-Router Go package trees explicitly:

   ```bash
   go test -count=1 ./internal/... ./cmd/...
   ```

2. **Run `go vet` one route file per invocation:**
   Pass one `route.go` file path per `go vet` call across `app/api/`:

   ```bash
   while IFS= read -r f; do
     go vet "$f" || exit 1
   done < <(find app/api -name 'route.go' | sort)
   ```

3. **Run `bun run build` as the full `goRoutes` compilation gate:**
   Run `bun run build` (`bun --bun next build` in `package.json`) to compile all Go API route handlers alongside TypeScript and Next.js App Router pages.

4. **Tidy with `-e` (`go mod tidy -e`):**
   `-e` makes tidy proceed despite the bracketed-package errors and still exit 0, writing a correct `go.mod`/`go.sum` (direct dependencies are no longer misclassified as `// indirect`). The malformed-import-path lines on stderr are expected; a non-zero exit still means tidy genuinely failed (e.g. a missing required module). `go.mod` has no setting to exclude specific directories from package loading — the toolchain's directory exclusions are `vendor`, `testdata`, dot/underscore-prefixed directories, and nested modules, none of which apply to required route paths: they cannot be renamed (Next.js routing); moving routes into a nested module would only move the same tidy failure into that module (its own `go mod tidy` scans the same bracketed dirs); and a `//go:build ignore` constraint on a route file would exclude the handler from the route package, since Go build constraints apply to route packages under `goRoutes`.

## Why This Matters

Every `route.go` handler under `app/api/` declares `package route` and serves as its own standalone entry point for Next.js `goRoutes`, rather than a shared Go library package. Because `go.mod` (`module cashnote`) sits at the repository root, the Go toolchain discovers all `app/api/**/[id]/**/route.go` directories whenever `./...` is expanded from root or the module is tidied. Scoping `go test` to `./internal/... ./cmd/...`, vetting each `route.go` file individually, and tidying with `go mod tidy -e` avoids bracketed-import-path failures while covering every package and handler.

## When to Apply

- Running Go tests locally or in automated verification loops after editing `internal/**`, `cmd/**`, or `app/api/**/route.go`.
- Adding or changing Go dependencies and running `go mod tidy` at the repository root.
- Adding new dynamic Next.js Go API routes under `app/api/**/[param]/route.go`.
- Writing verification instructions in implementation plans or subagent prompts so workers do not run bare `go test ./...`.

## Examples

### Before (fails during Go package resolution)

```bash
# Fails on bracketed [id] directories: malformed import path "...": invalid char '['
go test ./...

# Fails with: named files must all be in one directory
go vet app/api/categories/route.go 'app/api/categories/[id]/route.go'
```

### After (passes all Go package tests, all route checks, and Next.js build)

```bash
while IFS= read -r f; do
  go vet "$f" || exit 1
done < <(find app/api -name 'route.go' | sort) && go test -count=1 ./internal/... ./cmd/... && bun run build
```

```bash
# Exits 0 and writes a correctly classified go.mod/go.sum; the bracket errors on stderr are expected
go mod tidy -e
```

## Related

- `next.config.ts` (`experimental: { goRoutes: true }`)
- `docs/solutions/database-issues/sqlite-table-rebuild-begin-immediate-goroutes.md` — related Next.js `goRoutes` multi-process execution behavior on startup
- `docs/solutions/workflow-issues/nextjs-edge-instrumentation-node-only-imports.md` — sibling `goRoutes` pitfall: Node-only imports must load conditionally from `instrumentation.ts`
