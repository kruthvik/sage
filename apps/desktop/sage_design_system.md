---
name: "Sage — Cream & Ink Dot-Grid Learning"
description: "An eye-friendly, editorial-minimalist design system for Sage, pairing warm cream and near-black ink with Instrument Serif, Instrument Sans, and a subtle dot-grid canvas."
---

## Overview

Sage is a personal desktop learning studio built for curious people who want to learn anything without visual noise. The interface defaults to a **pure, cool obsidian studio** (`#09090B` ground with `#111113` surfaces, `#FAFAFA` crisp white ink, and a surgical `#38BDF8` ice-blue dot accent) designed to be effortless on the eyes during deep study. **Dots** serve as both spatial structure (a subtle 24px dot-grid canvas) and the core interactive language (connected concept nodes, dot-matrix mastery trackers, and dotted dividers).

The aesthetic blends **Minimalism** with **Spatial Editorial Craft**: generous negative space, crisp monochrome contrast, and clear 1-click access to previous sessions, sources, generated resources, and settings.

## Colors

The palette defaults to **Cool Obsidian Black** surfaces and **Crisp White** primary actions, paired with a calm **Ice Blue** accent for active states and **Emerald** strictly for mastered/ready status dots. Light mode tokens remain available for optional toggling.

```yaml
colors:
  light:
    primary: "#18181B"
    on-primary: "#FAFAFA"
    primary-container: "#27272A"
    on-primary-container: "#FAFAFA"
    secondary: "#0284C7"
    on-secondary: "#131313"
    secondary-container: "#E0F2FE"
    on-secondary-container: "#075985"
    tertiary: "#059669"
    on-tertiary: "#1C1C1C"
    tertiary-container: "#D1FAE5"
    on-tertiary-container: "#065F46"
    error: "#DC2626"
    on-error: "#FFFFFF"
    error-container: "#FEE2E2"
    on-error-container: "#7F1D1D"
    background: "#FAFAFA"
    on-background: "#18181B"
    surface: "#FAFAFA"
    surface-dim: "#E4E4E7"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F4F4F5"
    surface-container: "#ECECEE"
    surface-container-high: "#E4E4E7"
    surface-container-highest: "#D4D4D8"
    on-surface: "#18181B"
    surface-variant: "#F4F4F5"
    on-surface-variant: "#52525B"
    outline: "#71717A"
    outline-variant: "#E4E4E7"
    inverse-surface: "#18181B"
    inverse-on-surface: "#FAFAFA"
    inverse-primary: "#E4E4E7"
  dark:
    primary: "#FAFAFA"
    on-primary: "#09090B"
    primary-container: "#E4E4E7"
    on-primary-container: "#09090B"
    secondary: "#38BDF8"
    on-secondary: "#082F49"
    secondary-container: "#0C4A6E"
    on-secondary-container: "#E0F2FE"
    tertiary: "#34D399"
    on-tertiary: "#022C22"
    tertiary-container: "#064E3B"
    on-tertiary-container: "#D1FAE5"
    error: "#F87171"
    on-error: "#450A0A"
    error-container: "#7F1D1D"
    on-error-container: "#FEE2E2"
    background: "#09090B"
    on-background: "#FAFAFA"
    surface: "#09090B"
    surface-dim: "#050506"
    surface-bright: "#18181B"
    surface-container-lowest: "#050506"
    surface-container-low: "#111113"
    surface-container: "#18181B"
    surface-container-high: "#222226"
    surface-container-highest: "#2E2E33"
    on-surface: "#FAFAFA"
    surface-variant: "#18181B"
    on-surface-variant: "#A1A1AA"
    outline: "#71717A"
    outline-variant: "#27272A"
    inverse-surface: "#FAFAFA"
    inverse-on-surface: "#09090B"
    inverse-primary: "#27272A"
```

## Typography

Sage pairs **Instrument Serif** for expressive, thoughtful display and section headings with **Instrument Sans** for crisp, legible UI controls and reading copy, and **Spline Sans Mono** for timestamps, keyboard shortcuts, and mastery counts.

```yaml
typography:
  display-lg:
    fontFamily: "Instrument Serif"
    fontSize: 48px
    fontWeight: 400
    lineHeight: 54px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Instrument Serif"
    fontSize: 32px
    fontWeight: 400
    lineHeight: 38px
    letterSpacing: -0.25px
  display-md:
    fontFamily: "Instrument Serif"
    fontSize: 40px
    fontWeight: 400
    lineHeight: 46px
    letterSpacing: -0.4px
  display-md-mobile:
    fontFamily: "Instrument Serif"
    fontSize: 28px
    fontWeight: 400
    lineHeight: 34px
    letterSpacing: -0.2px
  headline-lg:
    fontFamily: "Instrument Serif"
    fontSize: 32px
    fontWeight: 400
    lineHeight: 38px
    letterSpacing: -0.2px
  headline-md:
    fontFamily: "Instrument Sans"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.2px
  title-lg:
    fontFamily: "Instrument Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.1px
  title-md:
    fontFamily: "Instrument Sans"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
  mono-sm:
    fontFamily: "Spline Sans Mono"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop layouts use a **Fixed-Max-Width Grid** (`max-w-[1160px]`) centered over the dot-grid canvas, with generous `48px` section rhythm and `24px` card padding. A strict `8px` spacing scale (with `4px` micro-steps) keeps dot matrices, cards, and typography aligned. On smaller viewports (`< 768px`), multi-column bento grids collapse to a single column and display headings step down to `-mobile` tokens.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 32px
```

## Elevation & Depth

Hierarchy relies on **tonal surface steps** (`surface` → `surface-container-low` → `surface-container-lowest` for elevated cards) paired with **1px ghost borders** (`outline-variant` at subtle contrast) and an ultra-soft ambient lift on interactive cards. The background canvas carries a fine `24px` **dot-grid pattern** (`1px` dots in `outline-variant` opacity) to evoke a clean studio notebook without visual noise.

## Shapes

Crisp Bento geometry: `16px` (`lg`) outer card corners, `8px` (`DEFAULT`) inner elements and badges, `12px` (`md`) for the primary topic command input, and `9999px` (`full`) for primary pill buttons, filter chips, and **dot indicators**.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Motion is quiet and tactile. Interactive state changes (dot fills, hover lifts, pill toggles) resolve in `120ms` so the workspace feels responsive, while panels and modals enter smoothly in `240ms`. Nothing loops or pulses purely for decoration.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Calm, curious, direct, and encouraging—never patronizing or hyped. Avoid buzzwords ("supercharge", "revolutionize", "unlock").
- **Capitalisation:** Sentence case for all headings, buttons, and labels.
- **Terminology:** Use **Paths** (not courses), **Concepts** (not modules), **Review** (not quiz/test), and **Mastery** (represented as dot-matrix progress).
- **Button and action labels:** Verb-first, outcome-specific (`Start learning`, `Continue path`, `Review 5 concepts`).
- **Numbers & time:** Use `tabular-nums` for all mastery counts, concept totals, and review estimates (`12 / 16 concepts`, `~6 min`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
