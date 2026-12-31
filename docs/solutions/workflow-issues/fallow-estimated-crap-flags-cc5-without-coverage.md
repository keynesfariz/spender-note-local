---
title: Fallow flags functions at cyclomatic complexity >= 5 via estimated CRAP without coverage
date: 2026-11-26
last_updated: 2026-12-15
category: workflow-issues
module: tooling
tags: [fallow, complexity, crap, lint, ci, typescript]
problem_type: workflow-issue
---

# Fallow Flags Functions at Cyclomatic Complexity >= 5 via Estimated CRAP Without Coverage

## Problem

When running `bun run lint` (`eslint --fix && bun run format && bun run audit --format json --quiet --explain --gate-marker agent`) or `bunx fallow`, newly added TypeScript/React functions with modest complexity (cyclomatic 5–8, cognitive 2–14) appear under **High complexity functions** with `30.0 ! CRAP (estimated coverage)` even though they are far below Fallow's `cyclomatic` and `cognitive` limits.

## Root Cause

`.fallowrc.json` sets no `health.maxCrap` key, so Fallow's tool-side default (`30`) applies — that default is assumed from the tool, not configured or verified in this repo — and `bun run lint` invokes `bunx fallow audit` without a `--coverage <coverage-final.json>` file. Without measured coverage, Fallow computes static estimated CRAP assuming 0% coverage:

`CRAP = CC² + CC`

At `CC = 5`, `5² + 5 = 30.0`, which hits the default threshold immediately. Every `??`, `||`, `&&`, `?:`, and `if` branch increments `CC` by 1, so a 10-line helper with a few nullish coalescing fallbacks can easily hit `CC = 5`.

## Solution

Keep new and modified TypeScript/React functions at **`CC <= 4`** (`CRAP <= 20`) instead of adding `// fallow-ignore-next-line complexity` suppressions (which also trigger Fallow's `added-suppression` diff-risk warning). Enforcement is indirect: `AGENTS.md` requires fixing new `fail` findings from `bunx fallow audit --gate-marker agent` before committing, and no config in this repo states the `CC <= 4` bound — this doc is its carrier:

- Extract small pure helpers for multi-field fallback resolution (e.g., `pickPreferredModel`, `resolveTimestamp`, `buildPersistedKey`).
- Replace long `||` chains with data-driven array checks (e.g., `[...fields].some(Boolean)` drops `CC` to 1).
- Split multi-concern React hooks (e.g., separate thread queries/mutations from `useChat` wiring) and extract conditional JSX blocks into small subcomponents.

## Verification

Run `bun run lint` and confirm Fallow reports:

`■ Metrics: dead code 0 · complexity 0 · duplication 0`
