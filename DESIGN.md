---
name: CashNote
description: Warm, approachable local-first personal bookkeeping with soft pill controls, warm stone neutrals, and pastel account coding.
colors:
  ocean-slate: "oklch(0.52 0.105 223.128)"
  ocean-slate-foreground: "oklch(0.984 0.019 200.873)"
  sage-cash: "#a8d8c4"
  sage-cash-foreground: "#0a2e0e"
  apricot-credit: "#fcab79"
  apricot-credit-foreground: "#3d1e12"
  link-cobalt: "#1b61c9"
  destructive-vermilion: "oklch(0.577 0.245 27.325)"
  paper-white: "oklch(1 0 0)"
  paper-stone-ink: "oklch(0.147 0.004 49.25)"
  paper-stone-surface: "oklch(0.967 0.001 286.375)"
  paper-stone-muted: "oklch(0.97 0.001 106.424)"
  paper-stone-muted-ink: "oklch(0.553 0.013 58.071)"
  paper-stone-border: "oklch(0.923 0.003 48.717)"
  paper-stone-ring: "oklch(0.709 0.01 56.259)"
  chart-1: "oklch(0.865 0.127 207.078)"
  chart-2: "oklch(0.715 0.143 215.221)"
  chart-3: "oklch(0.609 0.126 221.723)"
  chart-4: "oklch(0.52 0.105 223.128)"
  chart-5: "oklch(0.45 0.085 224.283)"
typography:
  headline:
    fontFamily: "Manrope, Inter, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Manrope, Inter, sans-serif"
    fontSize: "1rem"
    fontWeight: 500
    lineHeight: 1.4
  body:
    fontFamily: "Inter, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
  mono:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  sm: "0.375rem"
  md: "0.5rem"
  lg: "0.625rem"
  xl: "0.875rem"
  2xl: "1.125rem"
  4xl: "1.625rem"
spacing:
  card-sm: "1rem"
  card: "1.25rem"
  page-x: "1.5rem"
  page-y: "2rem"
components:
  button-primary:
    backgroundColor: "{colors.ocean-slate}"
    textColor: "{colors.ocean-slate-foreground}"
    rounded: "{rounded.4xl}"
    height: "2.25rem"
    padding: "0 0.75rem"
  button-secondary:
    backgroundColor: "{colors.paper-stone-surface}"
    textColor: "{colors.paper-stone-ink}"
    rounded: "{rounded.4xl}"
    height: "2.25rem"
    padding: "0 0.75rem"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.paper-stone-ink}"
    rounded: "{rounded.4xl}"
    height: "2.25rem"
    padding: "0 0.75rem"
  button-destructive:
    textColor: "{colors.destructive-vermilion}"
    rounded: "{rounded.4xl}"
    height: "2.25rem"
    padding: "0 0.75rem"
  card:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.paper-stone-ink}"
    rounded: "{rounded.2xl}"
    padding: "1.5rem"
  card-summary:
    backgroundColor: "{colors.paper-stone-surface}"
    textColor: "{colors.paper-stone-ink}"
    rounded: "{rounded.2xl}"
    padding: "1.5rem"
  input:
    textColor: "{colors.paper-stone-ink}"
    rounded: "{rounded.4xl}"
    height: "2.25rem"
    padding: "0.25rem 0.75rem"
  badge-wallet:
    backgroundColor: "{colors.sage-cash}"
    textColor: "{colors.sage-cash-foreground}"
    rounded: "{rounded.4xl}"
    height: "1.25rem"
    padding: "0.125rem 0.5rem"
  badge-credit:
    backgroundColor: "{colors.apricot-credit}"
    textColor: "{colors.apricot-credit-foreground}"
    rounded: "{rounded.4xl}"
    height: "1.25rem"
    padding: "0.125rem 0.5rem"
---

# Design System: CashNote

## Overview

**Creative North Star: "The Warm Bankbook"**

This design system treats personal finance like a well-kept desk ledger rather than a trading terminal or a noisy fintech dashboard. Built for a desktop-first, local-only spending tracker, it pairs warm stone neutrals with gentle rounded containers and pastel account tints so daily transaction review and monthly reconciliation feel calm, legible, and approachable.

Surfaces stay flat and softly framed with hairline rings instead of heavy drop shadows. Color is reserved for meaning: Ocean Slate anchors primary actions and charts, while Sage Cash and Apricot Credit immediately distinguish cash/wallet accounts from credit cards at a glance.

**Key Characteristics:**
- **Soft and friendly geometry:** Pill-shaped interactive controls paired with generous rounded cards.
- **Warm neutral canvas:** Paper Stone backgrounds and hairlines that keep dense financial tables easy on the eyes in both light and dark modes.
- **Semantic account tinting:** Pastel mint (`Sage Cash`) for wallets and pastel peach (`Apricot Credit`) for credit accounts, softened to subtle tinted cards in dark mode.
- **Desktop-first clarity:** Centered, spacious single-column workspace (`1152px` max width) with clear typographic separation between headings, UI copy, and tabular figures.

## Colors

A warm stone neutral foundation anchored by a calm Ocean Slate primary accent and two pastel semantic account tints.

### Primary
- **Ocean Slate** (`--primary`): Primary actions (such as "Sync now" and save/confirm buttons), the brand mark container, and the core hue family for the 5-step chart ramp (`--chart-1` through `--chart-5`). Paired with **Ocean Slate Foreground** (`--primary-foreground`) for crisp contrast.

### Secondary
- **Sage Cash** (`--wallet`): Dedicated to cash, bank, and wallet account surfaces and indicators. Uses deep forest ink (**Sage Cash Foreground**, `--wallet-foreground`) in light mode, and shifts to an 18% tint over `--card` with Sage Cash text in dark mode.

### Tertiary
- **Apricot Credit** (`--credit`): Dedicated to credit card account surfaces and indicators. Uses warm espresso ink (**Apricot Credit Foreground**, `--credit-foreground`) in light mode, and shifts to an 18% tint over `--card` with Apricot Credit text in dark mode.

### Neutral
- **Paper White** (`--background`, `--card`): Primary page canvas and default card surface in light mode; shifts to deep warm charcoal (`oklch(0.147 0.004 49.25)` background / `oklch(0.216 0.006 56.043)` card) in dark mode.
- **Paper Stone Ink** (`--foreground`, `--card-foreground`): Primary text and high-contrast icons.
- **Paper Stone Surface** (`--secondary`, `--summary`): Subtle tinted fill for secondary buttons, active navigation pills, and the monthly summary hero card (`bg-summary`).
- **Paper Stone Muted** (`--muted`) & **Paper Stone Muted Ink** (`--muted-foreground`): Quiet background wells, hover states, secondary descriptions, and metadata labels.
- **Paper Stone Border** (`--border`, `--input`) & **Paper Stone Ring** (`--ring`): Hairline dividers, input strokes, and 3px keyboard focus rings.
- **Link Cobalt** (`--link`): Inline navigational and recovery links (e.g., "Open Settings" inside error banners).
- **Destructive Vermilion** (`--destructive`): Delete actions, validation errors, and sync failure alerts, typically rendered on a 10–20% tinted pill surface rather than a harsh solid block.

### Named Rules
**The Account Tint Rule.** Reserve Sage Cash exclusively for wallet/cash/bank accounts and Apricot Credit exclusively for credit cards. Never repurpose them as decorative status badges.

**The Soft Destructive Rule.** Destructive buttons use a light tinted background (`10%` in light mode, `20%` in dark mode) with full-strength vermilion text rather than solid red fills, keeping the workspace calm.

## Typography

**Display / Heading Font:** Manrope (sans-serif fallback)
**Body Font:** Inter (sans-serif fallback)
**Label / Mono Font:** Geist Mono (ui-monospace fallback)

**Character:** Manrope brings geometric warmth to page titles and card headings, while Inter handles dense transaction lists, labels, and form controls with high screen legibility. Geist Mono supports tabular figures and technical identifiers.

### Hierarchy
- **Headline** (SemiBold `600`, `24px` / `1.5rem`, `1.25` line-height, `-0.02em` tracking): Page titles and primary monthly summary totals.
- **Title** (Medium `500`, `16px` / `1rem`, `1.4` line-height): Card titles (`CardTitle` uses `font-heading text-base font-medium`) and section headers.
- **Body** (Regular `400`, `14px` / `0.875rem`, `1.5` line-height): Default UI copy, table rows, card descriptions, and form values.
- **Label** (Medium `500`, `12px` / `0.75rem`, `1.33` line-height): Badges, compact `xs` buttons, chart axis ticks, and metadata captions.
- **Mono** (Regular `400`, `14px` / `0.875rem`, `1.4` line-height): Monospaced amounts, IDs, and technical settings values.

### Named Rules
**The Warm Heading Rule.** Use Manrope (`font-heading`) for card titles and page headings, and keep Inter (`font-sans`) for all body copy, controls, and table cells.

## Layout

- **Shell & Container:** Centered single-column workspace capped at `1152px` (`max-w-6xl`), with `16px` (`px-4`) horizontal padding on narrow screens and `24px` (`sm:px-6`) on desktop. Main content sits inside `32px` (`py-8`) vertical padding.
- **Sticky Header:** `64px` (`sm:h-16`) tall on desktop, pinned to the top (`sticky top-0 z-30`) with a translucent card surface (`bg-card/95 backdrop-blur`) and a hairline bottom border.
- **Card Rhythm:** Standard cards use `20px` (`1.25rem`) internal padding and vertical gap (`--card-spacing`), stepping down to `16px` (`1rem`) for compact (`size="sm"`) cards.
- **Responsive Adaptation:** Desktop-first (`sm` at `640px` transitions the header from a 2-row grid with horizontally scrollable nav to a single horizontal bar).

## Elevation & Depth

Surfaces are **flat and hairline-ringed** rather than lifted with drop shadows. Depth and hierarchy come from subtle 1px rings (`ring-1 ring-foreground/10` on cards), hairline borders (`border-b` on the sticky header), and gentle tonal shifts (`bg-summary` for the monthly summary card, `bg-input/30` for inputs, and pastel tints for account cards).

### Named Rules
**The Flat-By-Default Rule.** Do not add drop shadows to cards, buttons, or inputs. Use hairline rings (`foreground` at `10%` opacity) and tonal background fills to separate layers.

## Shapes

- **Pill Controls:** All interactive controls—buttons, text inputs, and badges—use full pill corners (`26px` / `1.625rem`, `rounded-4xl` derived from `calc(var(--radius) * 2.6)`).
- **Generous Cards:** Cards and containers use softly rounded `18px` (`1.125rem`, `rounded-2xl`) corners.
- **Brand Mark:** The header envelope/page monogram (`components/brand-mark.tsx`, decorative `aria-hidden` strokes in Ocean Slate Foreground) sits in a `10px` (`0.625rem`, `rounded-lg`) Ocean Slate rounded square to contrast gently with the surrounding pill navigation; the adjacent CashNote wordmark names the link.

## Components

Soft, approachable controls built on `@base-ui/react` and shadcn/ui (`base-maia` style) with consistent pill geometry and tactile press feedback.

### Buttons
- **Shape:** Full pill (`26px` / `1.625rem` radius).
- **Primary:** Ocean Slate fill with Ocean Slate Foreground text; `36px` (`h-9`) default height, `12px` horizontal padding (`px-3`), `14px` medium text. Sizes step from `xs` (`24px`) and `sm` (`32px`) to `lg` (`40px`), plus square icon variants.
- **Hover / Focus:** Smooth color transition (`80%` opacity on primary hover), subtle `1px` downward press (`active:translate-y-px`), and a `3px` focus-visible ring (`ring-ring/50`).
- **Secondary / Outline / Ghost / Destructive:** Secondary uses Paper Stone Surface; Outline uses a hairline border over `30%` input tint; Ghost is transparent until hover (`bg-muted`); Destructive uses a soft `10%` vermilion tint.

### Badges / Chips
- **Style:** Compact `20px` (`h-5`) pills (`26px` radius) with `8px` horizontal padding and `12px` medium text.
- **Variants:** Default (Ocean Slate), Secondary (Paper Stone Surface), Outline (hairline border), Ghost, and Soft Destructive, plus semantic account pills using Sage Cash and Apricot Credit.

### Cards / Containers
- **Corner Style:** Generous `18px` (`1.125rem`) radius.
- **Background:** Paper White (`bg-card`) by default; Paper Stone Surface (`bg-summary`) with transparent ring for the monthly net-spending summary card.
- **Shadow Strategy:** Flat, framed by a `1px` hairline ring (`ring-1 ring-foreground/10`).
- **Internal Padding:** `20px` (`1.25rem`) default, `16px` (`1rem`) compact.

### Inputs / Fields
- **Style:** Pill-shaped (`26px` radius), `36px` (`h-9`) height, hairline `--input` border over a subtle `30%` tinted background (`bg-input/30`), `12px` horizontal padding.
- **Focus:** Border shifts to `--ring` with a `3px` `ring-ring/50` halo.
- **Error / Disabled:** `aria-invalid` shifts border and `3px` ring to Destructive Vermilion; disabled drops to `50%` opacity.

### Navigation
- **Style:** Horizontal row of `sm` (`32px`) pill buttons inside the sticky translucent header. Inactive items use the `ghost` variant; the current route uses `secondary` (`Paper Stone Surface`) with `aria-current="page"`.
- **Actions:** Right-aligned circular light/dark theme toggle (`32px` outline icon button) paired with the primary Ocean Slate "Sync now" pill button.

## Do's and Don'ts

### Do:
- **Do** use semantic CSS tokens (`--primary`, `--wallet`, `--credit`, `--summary`, `--muted`) instead of hardcoded hex or OKLCH values in components.
- **Do** keep interactive controls pill-shaped (`rounded-4xl`) and containers softly rounded (`rounded-2xl`) to preserve the Warm Bankbook silhouette.
- **Do** preserve light and dark mode parity for all semantic surfaces, especially the softened 18% account tints in `.dark`.
- **Do** use hairline rings (`ring-1 ring-foreground/10`) and tonal fills rather than drop shadows to separate cards.

### Don't:
- **Don't** introduce heavy drop shadows, neon accents, or sharp `0px` corners that clash with the soft, approachable ledger feel.
- **Don't** use Sage Cash or Apricot Credit for generic alerts or non-account UI; keep them strictly tied to wallet and credit semantics.
- **Don't** use solid bright red fills for destructive buttons when the soft tinted destructive pill variant is available.
