---
name: "VahanGo Design System"
description: "High-contrast, sunlight-readable mobility design system for VahanGo, a Hyderabad-based ride-hailing and intercity ride-sharing platform."
---

## Overview

VahanGo is an Indian ride-hailing and intercity ride-sharing platform based in Hyderabad. The design language is **Clean, High-Contrast, and Trustworthy**: built for outdoor sunlight legibility, rapid one-handed thumb interaction on mobile, and dense operational clarity on admin desktop consoles. Large touch targets (minimum 48px), crisp 1px borders over subtle card surfaces, and unambiguous semantic colors ensure riders, driver-partners, and dispatchers can act with confidence in seconds.

## Colors

The palette anchors on deep Indigo (`#1E1B4B`) for authority and primary actions, paired with bright Amber (`#F59E0B`) for high-visibility callouts and transit highlights. Surfaces stay pure White (`#FFFFFF`) and cool Slate (`#F8FAFC`) to maximize contrast in direct sunlight.

- **Primary (`#1E1B4B`):** Deep indigo for headers, primary buttons, active navigation, and primary text. Paired exclusively with `#FFFFFF` text.
- **Accent (`#F59E0B`):** Warm amber for secondary CTAs, live ride badges, ratings, and surge/route highlights. **Text on amber (`accent`) surfaces and buttons MUST always be `#1E1B4B` (`on-accent`), never white.**
- **Background & Cards:** Pure `#FFFFFF` page background with `#F8FAFC` (`surface-card`) for elevated cards and `#F1F5F9` (`surface-container`) for inputs and secondary chips.
- **Semantic Status:** `#15803D` (`success`) for verified badges, completed rides, and online toggles; `#DC2626` (`danger`) for SOS emergency buttons, cancellations, and rejected/expired documents.

```yaml
colors:
  primary: "#1E1B4B"
  on-primary: "#FFFFFF"
  primary-container: "#E3DFFF"
  on-primary-container: "#181445"
  accent: "#F59E0B"
  on-accent: "#1E1B4B"
  accent-container: "#FEF3C7"
  on-accent-container: "#472A00"
  background: "#FFFFFF"
  on-background: "#1E1B4B"
  surface: "#FFFFFF"
  on-surface: "#1E1B4B"
  surface-card: "#F8FAFC"
  on-surface-card: "#1E1B4B"
  surface-container: "#F1F5F9"
  on-surface-container: "#1E1B4B"
  on-surface-variant: "#475569"
  outline: "#CBD5E1"
  outline-variant: "#E2E8F0"
  success: "#15803D"
  on-success: "#FFFFFF"
  success-container: "#DCFCE7"
  on-success-container: "#14532D"
  danger: "#DC2626"
  on-danger: "#FFFFFF"
  danger-container: "#FEE2E2"
  on-danger-container: "#7F1D1D"
```

## Typography

**Inter** is used across all roles for its tall x-height, crisp tabular numerals (`tabular-nums`) for fares (`₹`), phone numbers (`+91`), OTPs, and TS number plates, and clear legibility on mobile screens in outdoor glare.

```yaml
typography:
  display-lg:
    fontFamily: "Inter"
    fontSize: 40px
    fontWeight: 700
    lineHeight: 48px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Inter"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Inter"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.2px
  title-lg:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Inter"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.3px
```

## Layout & Spacing

A strict **8px spacing grid** (with a 4px half-step for tight icon-to-label alignment) governs all padding, gaps, and margins. Mobile screens (`390px`) use `16px` horizontal page padding and a consistent `64px` top header plus `64px` bottom navigation bar where applicable. Desktop screens (`1280px`) use a persistent `240px` left sidebar or full-width `max-w-7xl` container with `24px` gutters. Interactive touch targets are at least `48px` tall.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 16px
```

## Elevation & Depth

Hierarchy relies on **tonal surface contrast** (`#FFFFFF` background vs `#F8FAFC` cards) paired with crisp `1px` `outline-variant` (`#E2E8F0`) borders rather than heavy drop shadows, which wash out in bright sunlight. Floating bottom sheets and primary sticky bars use a subtle `1px` top border and minimal elevation.

## Shapes

A consistent **12px corner radius** (`rounded-md` / `rounded`) unifies all cards, buttons, inputs, and map overlays. Pills and status badges use `rounded-full`.

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are crisp and functional (120ms–200ms), never decorative. Only `transform`, `opacity`, and color properties animate.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

Copy is direct, local, and action-oriented in Indian English.
- **Formatting:** All currency uses `₹` with `tabular-nums` (e.g., `₹145`, `₹1,250`). Phone numbers use `+91 98490 12345`. Vehicle plates use Telangana format (`TS 09 UB 4821`, `TS 07 GA 9012`).
- **Action Labels:** Specific verbs (`Request Auto`, `Verify OTP`, `Share Live Trip`, `Approve KYC`), never generic `Submit` or `OK`.
- **Do's and Don'ts:**
  - **Do** keep text on `#F59E0B` (`bg-accent`) buttons and badges in `#1E1B4B` (`text-on-accent`).
  - **Don't** ever put white text (`text-on-primary` or `text-white`) on `#F59E0B` (`bg-accent`).
  - **Do** reuse the exact same header, bottom navigation, button, and card structures across screens in the same app shell.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
