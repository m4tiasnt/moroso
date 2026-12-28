---
name: moroso
description: Collaborative mobile-first expense splitting PWA separating immediate cashflow from deferred credit with tactile travel-gear clarity.
colors:
  pebble-canvas: "#F2F1EC"
  crisp-surface: "#FFFFFF"
  warm-subtle: "#EAE8E0"
  paper-elevated: "#FAF9F6"
  obsidian-shell: "#181B20"
  obsidian-card: "#22262D"
  ink-primary: "#181B20"
  slate-secondary: "#585D68"
  ash-muted: "#767B86"
  shell-ink: "#F7F6F2"
  shell-muted: "#A7ADB8"
  border-pebble: "#E3E0D6"
  border-stone: "#CCC8BC"
  now-vermilion: "#C83726"
  now-vermilion-hover: "#B22E1E"
  now-blush: "#FDECE9"
  now-ink: "#B33020"
  now-border: "#F5C6BF"
  now-shell-bg: "#2A1D1C"
  now-shell-fg: "#FF9485"
  later-emerald: "#13795B"
  later-mint: "#E4F4EE"
  later-ink: "#0E6148"
  later-border: "#B9E2D3"
  later-shell-bg: "#152621"
  later-shell-fg: "#6EE7B7"
  night-canvas: "#101216"
  night-surface: "#181C22"
  night-subtle: "#21262F"
  night-elevated: "#1E232B"
  night-shell: "#151920"
  night-shell-card: "#1F242D"
  night-ink: "#F5F4F0"
  night-secondary: "#A5ABB7"
  night-muted: "#808796"
  night-border: "#272D38"
  night-border-strong: "#394150"
  night-now-coral: "#D4402D"
  night-now-coral-hover: "#E04C39"
  night-now-fg: "#FF9A8D"
  night-later-jade: "#2EB88A"
  night-later-fg: "#6EE7B7"
typography:
  display:
    fontFamily: "Manrope, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.025em"
    fontFeature: "'tnum' 1"
  headline:
    fontFamily: "Manrope, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Manrope, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 800
    lineHeight: 1.3
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Manrope, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.45
    letterSpacing: "0em"
  label:
    fontFamily: "Manrope, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.01em"
  tabular-amount:
    fontFamily: "Manrope, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.025em"
    fontFeature: "'tnum' 1"
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  fab: "18px"
  sheet: "24px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  touch: "44px"
components:
  button-primary:
    backgroundColor: "{colors.ink-primary}"
    textColor: "{colors.crisp-surface}"
    rounded: "{rounded.lg}"
    padding: "0 20px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.obsidian-card}"
  fab-primary:
    backgroundColor: "{colors.now-vermilion}"
    textColor: "{colors.crisp-surface}"
    rounded: "{rounded.fab}"
    width: "56px"
    height: "56px"
  fab-primary-hover:
    backgroundColor: "{colors.now-vermilion-hover}"
  liquidity-card-now:
    backgroundColor: "{colors.now-shell-bg}"
    textColor: "{colors.shell-ink}"
    rounded: "{rounded.lg}"
    padding: "12px 14px"
  liquidity-card-later:
    backgroundColor: "{colors.later-shell-bg}"
    textColor: "{colors.shell-ink}"
    rounded: "{rounded.lg}"
    padding: "12px 14px"
  badge-now:
    backgroundColor: "{colors.now-blush}"
    textColor: "{colors.now-ink}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
  badge-later:
    backgroundColor: "{colors.later-mint}"
    textColor: "{colors.later-ink}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
  avatar-md:
    rounded: "{rounded.md}"
    size: "40px"
  bottom-nav:
    backgroundColor: "{colors.crisp-surface}"
    textColor: "{colors.ash-muted}"
    height: "62px"
    padding: "6px 8px 4px"
---

# Design System: Moroso

## Overview
**Creative North Star: "Equipaje de mano"**

Moroso is designed like well-built carry-on travel gear: compact, tactile, unmistakably organized, and ready to operate with one thumb on the move. Every surface separates what matters right now from what can wait until later—so a group of friends opening a shared trip link knows their real **Pagar ya** and **Crédito / después** standing in under two seconds without parsing spreadsheets or billing jargon.

The light canvas pairs warm stone pebble (`#F2F1EC`) with crisp white cards (`#FFFFFF`) anchored beneath an obsidian-ink shell header (`#181B20`). Semantic color is reserved strictly for liquidity meaning: vermilion-coral for immediate cash obligations (**Pagar ya**) and alpine-emerald for deferred credit (**Crédito / después**). Night-calibrated dark mode shifts to deep slate-obsidian (`#101216` / `#181C22`) with lifted coral and jade accents to eliminate glare during late dinners or flights.

We explicitly reject generic cold slate dashboards, decorative gradients, hero illustrations, fake online status dots next to user names, and cramped desktop-first tables.

**Key Characteristics:**
- Tactile, one-handed mobile-first clarity designed for 3-tap expense logging.
- Strict dual-lane semantic split between **Pagar ya** (vermilion-coral) and **Crédito / después** (alpine-emerald).
- Warm stone-pebble light mode anchored by an obsidian-ink header shell, paired with glare-free slate-obsidian dark mode.
- Variable Manrope typography with mandatory tabular numerals across all balances, totals, and amounts.
- Quiet utilitarian discipline: zero decorative gradients, zero marketing filler, zero visible internal enums.

## Colors
A warm, restrained pebble-and-obsidian neutral palette that lets two high-signal semantic accents carry every liquidity decision.

### Primary — Pagar ya (Vermilion-Coral)
- **Now Vermilion** (`#D94432`): Primary immediate-liquidity accent, floating `+` action button, focus rings, and active text caret in light mode.
- **Now Vermilion Hover** (`#C23827`): Pressed/hover state for the `+` action button in light mode.
- **Now Blush** (`#FDECE9`): Soft tint background for **Pagar ya** badges and immediate-debt states.
- **Now Ink** (`#B33020`): High-contrast text color paired on Now Blush surfaces.
- **Now Border** (`#F5C6BF`): Subtle hairline border for **Pagar ya** callouts on light surfaces.
- **Now Shell Bg** (`#2A1D1C`): Warm-tinted dark card surface inside the obsidian header strip for the **Pagar ya** lane.
- **Now Shell Fg** (`#FF9485`): Luminous coral label ink readable against Now Shell Bg.

### Secondary — Crédito / después (Alpine-Emerald)
- **Later Emerald** (`#13795B`): Deferred-liquidity indicator dot and positive-credit accent in light mode.
- **Later Mint** (`#E4F4EE`): Soft tint background for **Crédito / después** badges and positive-credit pills.
- **Later Ink** (`#0E6148`): High-contrast text color paired on Later Mint surfaces.
- **Later Border** (`#B9E2D3`): Subtle hairline border for deferred-liquidity callouts.
- **Later Shell Bg** (`#152621`): Deep pine card surface inside the obsidian header strip for the **Crédito / después** lane.
- **Later Shell Fg** (`#6EE7B7`): Luminous mint label ink readable against Later Shell Bg.

### Neutral — Light Mode Surfaces & Ink
- **Pebble Canvas** (`#F2F1EC`): Warm stone page background behind scrollable feeds and sheets.
- **Crisp Surface** (`#FFFFFF`): Elevated list cards, bottom navigation bar, and bottom sheet panel background.
- **Warm Subtle** (`#EAE8E0`): Soft neutral fill for skeleton blocks, active tab pill indicators, and hover fills on fine pointers.
- **Paper Elevated** (`#FAF9F6`): Gently lifted secondary surface inside cards and grouped controls.
- **Obsidian Shell** (`#181B20`): Persistent top navigation shell and liquidity summary band; doubles as the default light-mode primary action button fill.
- **Obsidian Card** (`#22262D`): Subtle hover/nested surface on obsidian-shell contexts.
- **Ink Primary** (`#181B20`): Primary headings, titles, and monetary amounts on light surfaces.
- **Slate Secondary** (`#585D68`): Supporting copy, dates, payment methods, and secondary icons.
- **Ash Muted** (`#767B86`): Inactive bottom tab labels and tertiary metadata.
- **Shell Ink** (`#F7F6F2`): Primary foreground inside the obsidian header and toasts.
- **Shell Muted** (`#A7ADB8`): Header action icons and secondary sync indicators on obsidian backgrounds.
- **Border Pebble** (`#E3E0D6`): Hairline 1px dividers separating cards, sheet headers, and the bottom nav.
- **Border Stone** (`#CCC8BC`): Stronger tactile divider used for mobile sheet grabbers and emphasized outlines.

### Night-Calibrated Dark Mode (`.dark`)
- **Night Canvas** (`#101216`): Glare-free deep slate-obsidian app background.
- **Night Surface** (`#181C22`): Primary card, sheet, and bottom navigation background.
- **Night Subtle** (`#21262F`): Active tab pill indicator, skeleton blocks, and quiet secondary fills.
- **Night Elevated** (`#1E232B`): Secondary lifted surface for grouped controls.
- **Night Shell** (`#151920`) / **Night Shell Card** (`#1F242D`): Dark-mode top bar and toast shell.
- **Night Ink** (`#F5F4F0`) / **Night Secondary** (`#A5ABB7`) / **Night Muted** (`#808796`): Warm off-white primary text paired with cool neutral secondary hierarchy. In dark mode, primary action buttons invert to `#F5F4F0` fill with `#14171C` text.
- **Night Border** (`#272D38`) / **Night Border Strong** (`#394150`): Quiet hairline borders separating elevated dark layers.
- **Night Now Coral** (`#EB5B47`), **Hover** (`#F06D5B`), **Fg** (`#FF9A8D`): Calibrated vermilion-coral tokens with `rgba(235, 91, 71, 0.16)` tint fills and `rgba(235, 91, 71, 0.32)` borders.
- **Night Later Jade** (`#2EB88A`), **Fg** (`#6EE7B7`): Calibrated emerald tokens with `rgba(46, 184, 138, 0.16)` tint fills and `rgba(46, 184, 138, 0.32)` borders.

### Participant Avatar Pastel Tones
Deterministic tones assigned by hashing the participant ID or name across 6 high-contrast pairs (light / dark): Coral (`#FCE8E4`/`#A82E1F` · `#3A201D`/`#FF9E91`), Emerald (`#E3F3EC`/`#0E6148` · `#173028`/`#72E5BE`), Amber (`#FBF0D5`/`#8E5209` · `#332713`/`#F6C86E`), Cobalt (`#E6EEF9`/`#22468C` · `#1B283D`/`#93B8F8`), Plum (`#F2E9F9`/`#66318F` · `#2C1F38`/`#CFA6F2`), and Teal (`#E4F2F4`/`#115E6B` · `#162E33`/`#7CD7E6`).

### Named Rules
**The Two-Lane Color Rule.** Vermilion-coral (`#D94432` / `#EB5B47`) and alpine-emerald (`#13795B` / `#2EB88A`) are strictly reserved for **Pagar ya** and **Crédito / después** liquidity semantics (plus primary add-action affordance). Never spend them on decorative banners or unrelated UI chrome.

**The Soft Tint, Strong Ink Rule.** Always pair low-saturation semantic backgrounds (`#FDECE9`, `#E4F4EE`, or 14–16% alpha in dark mode) with darker/brighter high-contrast text (`#B33020`, `#0E6148`, `#FF9A8D`, `#6EE7B7`) to sustain WCAG AA contrast.

## Typography
**Display / Body / Numeric Font:** `Manrope` (variable font, weights `200`–`800`, self-hosted WOFF2 latin & latin-ext), falling back to `-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`. Geometric yet warm with open counters that stay crisp at small mobile sizes and bold negative-tracked monetary figures.

### Hierarchy
- **Display / Tabular Amount** (`800`, `1.25rem` mobile / `1.5rem` `sm+`, `line-height: 1.2`, `letter-spacing: -0.025em`, `tabular-nums`): Personal **Pagar ya** and **Crédito / después** totals inside the obsidian header strip.
- **Headline** (`700`, `1.25rem`, `line-height: 1.25`, `letter-spacing: -0.02em`): Empty states, error states, and centered onboarding headings.
- **Title** (`800`, `1.0625rem`, `line-height: 1.3`, `letter-spacing: -0.02em`): Sticky trip header title and bottom sheet headers (`1rem`, `700`).
- **Body** (`500`, `0.875rem`, `line-height: 1.45`): Supporting copy, descriptions, toast messages, and expense feed metadata.
- **Label** (`700`, `0.6875rem`, `line-height: 1.2`, `letter-spacing: 0.01em`): Liquidity lane tags, compact badges, and bottom navigation labels.

### Named Rules
**The Tabular Figures Rule.** Every currency amount, balance, signed delta, percentage, and exchange rate must use `font-variant-numeric: tabular-nums` (`tabular-nums`) so vertical columns stay rock-steady during live updates.

## Layout
A single-column, thumb-friendly layout centered at `max-w-2xl` (`672px`) with `16px` horizontal padding (`px-4`) so mobile and tablet viewports share the same calm reading measure.

- **Top shell:** Sticky obsidian header (`min-height: 56px`) respecting `env(safe-area-inset-top)`. On the `Gastos` tab, it flows seamlessly into a rounded bottom (`24px`) dual-lane liquidity strip using a 2-column grid (`grid-cols-2 gap-2.5`).
- **Scrollable main region:** Anchored by `16px` top padding and generous bottom clearance (`calc(6.75rem + env(safe-area-inset-bottom))`) so the final list row always clears both the fixed bottom bar and the floating `+` button.
- **Bottom navigation & FAB:** Fixed `3`-tab bottom bar (`Gastos | Balances | Ajustes`) respecting `env(safe-area-inset-bottom)`. The floating `+` button anchors at `right: 16px` and `bottom: calc(5rem + env(safe-area-inset-bottom))` on `Gastos` and `Balances`.
- **Breakpoints:** Mobile-first default (`< 640px`), with `sm` (`640px`) stepping summary figures from `1.25rem` to `1.5rem` and transforming bottom sheets into centered dialogs (`max-w-lg`, `rounded-[24px]`).
- **Touch targets:** Every interactive control maintains at least `44px × 44px` minimum hit area.

## Elevation & Depth
Visual hierarchy uses quiet tonal layering (`#F2F1EC` canvas → `#FFFFFF` surface → `#181B20` obsidian shell) reinforced by crisp `1px` borders (`#E3E0D6` light / `#272D38` dark). Structural shadows are reserved exclusively for floating layers (`FAB`, `BottomSheet`, `Toast`).

### Shadow Vocabulary
- **Header Seam** (`0 1px 0 var(--border-shell)`): Crisp 1px inner-glow edge separating the sticky obsidian header from scrolled content.
- **FAB Lift** (`0 10px 24px rgba(24, 27, 32, 0.24)` light · `0 10px 24px rgba(0, 0, 0, 0.45)` dark): Grounded ambient elevation beneath the coral `+` action button.
- **Sheet Lift** (`0 -12px 40px rgba(16, 18, 22, 0.18)` light · `0 -12px 40px rgba(0, 0, 0, 0.5)` dark): Upward shadow separating the bottom sheet modal from the dimmed backdrop (`rgba(16, 18, 22, 0.55)` with `backdrop-blur(2px)`).
- **Toast Float** (`0 10px 28px rgba(16, 18, 22, 0.28)`): Subtle floating pill elevation above the bottom navigation bar.

### Named Rules
**The Tonal Ground, Floating Shadow Rule.** Flat inline cards rely on tonal contrast and `1px` borders (`#E3E0D6` / `#272D38`), never drop shadows. Reserve shadows strictly for overlays and the thumb-zone `+` button.

## Shapes
Rounded, approachable travel-gear geometry that softens high-density numbers without slipping into overly bubbly pill clutter.

- **Bottom Sheet & Header Shell:** `24px` corners (`rounded-t-[24px]` on mobile sheets, `rounded-b-[24px]` on the dual-lane liquidity header strip).
- **Floating `+` Action Button:** `18px` squircle (`rounded-[18px]`) distinguishing the primary creation trigger from circular icon buttons.
- **Cards, Dual-Lane Tiles & Large Avatars:** `16px` (`rounded-2xl`).
- **Standard Avatars (`sm` / `md`):** `12px` (`rounded-xl`) rounded squares for crisp legibility in feeds.
- **Chips, Badges, Toasts, Grabber & `xs` Avatar:** Full pill (`9999px`).
- **Motion Curves:** Tactile `pressable` scale (`0.975`) with `150ms` `--ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`). Bottom sheets enter in `230ms` with `--ease-drawer` (`cubic-bezier(0.32, 0.72, 0, 1)`), respecting `prefers-reduced-motion: reduce`.

## Components
### Dual-Lane Liquidity Summary Strip
The signature element of Moroso: two equal cards seated inside the rounded-bottom obsidian shell showing real-time personal balances for **Pagar ya** and **Crédito / después**.
- **Shape & Spacing:** `16px` radius, `12px 14px` padding, `10px` grid gap.
- **Color Roles:** Warm tint (`#2A1D1C` / `rgba(217, 68, 50, 0.45)` border) with `#FF9485` label for **Pagar ya**; pine tint (`#152621` / `rgba(19, 121, 91, 0.48)` border) with `#6EE7B7` label for **Crédito / después**. Both show crisp white tabular figures and a subtle `65%` white helper subtitle (`Al día`, `Debés pagar`, `Al resumen`).
- **States:** Interactive buttons that jump straight to `Balances`, applying `scale(0.975)` on active press and `2px` `#D94432` outline on `:focus-visible`.

### Coral FAB `+`
The primary thumb-zone creation button anchored above the bottom bar on `Gastos` and `Balances`.
- **Shape & Color:** `56px × 56px` squircle (`18px` radius), `#D94432` fill (`#EB5B47` dark), white `24px` plus icon (`stroke-width: 2.5`), elevated by FAB Lift shadow.
- **States:** Hover darkens to `#C23827` (`#F06D5B` dark); active presses to `scale(0.975)`; focus displays `2px` `#D94432` outline with `2px` offset.

### Primary Action Button
Used on empty states, error recovery, and sheet confirmations.
- **Shape & Color:** `48px` minimum height, `16px` radius, `0 20px` padding. Uses `#181B20` fill with `#FFFFFF` bold text in light mode; inverts to `#F5F4F0` fill with `#14171C` text in dark mode.
- **States:** Active press scales to `0.975`; disabled suppresses scale transform; focus displays `2px` `#D94432` outline.

### Liquidity Badge & Dot
Compact status indicators attached to movement rows and summaries.
- **Liquidity Dot:** `8px` (`sm`) or `10px` (`md`) solid circle in `#D94432` (**Pagar ya**) or `#13795B` (**Crédito / después**).
- **Liquidity Badge:** Full pill (`9999px`), `2px 8px` compact or `4px 10px` default padding, `11px`/`12px` bold label paired with a leading `LiquidityDot`. Uses `#FDECE9` / `#B33020` for **Pagar ya** and `#E4F4EE` / `#0E6148` for **Crédito / después**.

### Participant Avatar
Deterministic two-letter initial monogram used across the identity chip, feeds, and balances without needing profile photos.
- **Sizes & Shape:** `xs` (`24px` circle, header identity chip), `sm` (`32px`, `12px` radius), `md` (`40px`, `12px` radius), `lg` (`44px`, `16px` radius).
- **Color Roles:** Deterministically hashed across 6 accessible pastel tone pairs with calibrated dark-mode equivalents. Never append fake online/status dots to avatars.

### Bottom Navigation Bar
Fixed 3-tab mobile bar (`Gastos | Balances | Ajustes`) styled to feel native on both iOS and Android.
- **Shape & Color:** Full-width surface (`#FFFFFF` / `95%` opacity with `backdrop-blur-md`, `1px` top border `#E3E0D6`), safe-area bottom inset padding. Active tab wraps its icon in a `48px × 28px` pill (`#EAE8E0` light / `#21262F` dark) with `#181B20` / `#F5F4F0` ink; inactive tabs use `#767B86` / `#808796`.
- **States:** Minimum `50px` tap target height per tab, `aria-current="page"` on active item, tactile press scale `0.975`.

### Bottom Sheet & Toast
- **Bottom Sheet:** Slides up on mobile (`rounded-t-[24px]`, `36px × 4px` grabber pill in `#CCC8BC`) and converts to a centered dialog (`max-w-lg`, `rounded-[24px]`) on `sm+` viewports. Sticky footer honors `env(safe-area-inset-bottom)`.
- **Toast:** Centered dark shell pill (`#181B20`, `#F7F6F2` text, `10px 16px` padding) floating just above the bottom navigation bar (`bottom: calc(5.5rem + env(safe-area-inset-bottom))`).

## Do's and Don'ts
### Do:
- **Do** use `tabular-nums` (`font-variant-numeric: tabular-nums`) on every currency amount, balance, percentage, and rate.
- **Do** separate every liquidity summary and badge into **Pagar ya** (`#D94432` / `#EB5B47`) and **Crédito / después** (`#13795B` / `#2EB88A`) using human Spanish labels.
- **Do** keep all interactive buttons, tabs, chips, and icon actions at or above `44px × 44px` with `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` respected.
- **Do** use warm pebble (`#F2F1EC`), crisp white (`#FFFFFF`), and `1px` borders (`#E3E0D6`) for inline surfaces, shifting cleanly to night-calibrated slate-obsidian (`#101216`, `#181C22`, `#272D38`) in `.dark`.
- **Do** gate hover highlights behind `@media (hover: hover) and (pointer: fine)` so touch devices never get stuck hover states.
- **Do** honor `prefers-reduced-motion: reduce` by collapsing transform animations into quick opacity fades.

### Don't:
- **Don't** display raw technical enums (`IMMEDIATE`, `DEFERRED`, `BY_LIQUIDITY`, `UNIFIED`, `BY_CURRENCY`) anywhere in visible UI copy.
- **Don't** add fake green online/status dots next to participant names or avatars.
- **Don't** apply drop shadows to inline list cards or flat section panels; reserve elevation for floating layers (`FAB`, `BottomSheet`, `Toast`).
- **Don't** spend vermilion-coral or alpine-emerald on decorative banners, charts, or marketing hero gradients.
- **Don't** expand the bottom navigation bar beyond its exact 3 tabs (`Gastos | Balances | Ajustes`) plus the floating `+` button.
- **Don't** omit explicit light/dark semantic pairs or put low-contrast ink on saturated coral or emerald fills.
