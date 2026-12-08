---
title: Keep the same color roles in light and dark mode
date: 2026-11-24
category: design-patterns
module: UI Components
problem_type: design_pattern
component: frontend
severity: low
applies_when:
  - Changing the app palette or adding a color cue to a shared UI component
tags: [theming, dark-mode, color-tokens, contrast]
---

# Keep the same color roles in light and dark mode

## Context

The initial warm dark palette used espresso surfaces and cream primary buttons. Even with readable text, switching from light mode made Spender feel like a different theme. The accepted revision used warm charcoal and off-white for the base, with the same accents carrying the same meaning in both modes.

## Guidance

Define shared accent colors in [the global stylesheet](../../../app/globals.css) and let each theme set their intensity through semantic tokens. The primary accent marks primary actions, selection, and the monthly summary tint, mint identifies wallets, and peach identifies credit cards. In dark mode, mix each accent into the card surface (`color-mix`) to keep the hue visible without making the surface bright.

For example, [MonthlySummary](../../../components/dashboard/monthly-summary.tsx) applies `.monthly-summary`, which mixes `--primary` into `--card`, while secondary summary surfaces use `--summary` (mapped to `--secondary` in both modes). Account icons follow the same approach through `bg-wallet` and `bg-credit` in [AccountCard](../../../components/accounts/account-card.tsx) and [AccountsViewSections](../../../components/accounts/accounts-view-sections.tsx).

## When to apply

When changing a shared color, compare the same screen in both modes. Check whether accents still draw attention to the same controls and information, then measure contrast against the backgrounds where those colors actually appear. Contrast checks alone did not catch the mismatch in the earlier palette.
