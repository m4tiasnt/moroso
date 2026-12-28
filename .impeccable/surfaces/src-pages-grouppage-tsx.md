---
version: 1
slug: "src-pages-grouppage-tsx"
primary_target: "src/pages/GroupPage.tsx"
related_targets: ["src/pages/HomePage.tsx"]
---

# Surface Brief: Moroso PWA (Group & Home)

- **Scope:** Full app redesign (`HomePage`, `GroupPage`, `ExpensesTab`, `BalancesTab`, `SettingsTab`, `MovementSheet`, `MovementDetailSheet`, `IdentityPicker`, `BottomSheet`, `ConfirmDialog`, `Toast`, `LiquidityDot`, `index.css`).
- **Mode:** Operate (mobile-first PWA for iOS & Android).
- **Audience & Job:** Friends, couples, and travel mates on trips/outings checking in <2 seconds how much they owe/are owed right now (**Pagar ya**) vs deferred (**Crédito / después**) and logging expenses in 3 taps with one hand.
- **Constraints:** Preserve all financial math, Firestore offline-first behavior, 3-tap rule, 44px+ touch targets, safe areas, WCAG AA contrast in light & dark mode, zero technical jargon, zero decorative AI slop (no fake status dots next to names).

## Direction contract

- **THESIS:** Owns tactile, one-handed travel-gear clarity where **Pagar ya** and **Crédito / después** are immediately legible above the fold, refusing cold generic slate/Tailwind dashboard boxes.
- **OWN-WORLD:** Warm stone-pebble ground (`#F2F1EC`) with crisp white surfaces (`#FFFFFF`), obsidian-ink shell header (`#181B20`), vermilion-coral (`#D94432`) for Pagar ya, alpine-emerald (`#13795B`) for Crédito / después, calibrated dark slate-obsidian night mode (`#111317` / `#191D23`), Manrope tabular typography, and soft participant initial avatars.
- **STORY:** User opens the trip link, sees their real **Pagar ya** and **Crédito / después** standing in under 2 seconds, scans recent expenses by participant avatar and payment lane, taps `+` with their thumb to log a movement in 3 taps, or settles balances with one tap.
- **FIRST VIEWPORT:** Compact dark obsidian top bar (back, trip title, copy-link, clean avatar-chip identity trigger without fake status dot), integrated dual-lane **Pagar ya / Crédito** summary strip, scrollable filter pills and date-grouped expense feed on warm pebble ground, anchored by a native-feel iOS/Android bottom tab bar (`Gastos | Balances | Ajustes`) + prominent coral `+` action button.
- **FORM:** Equipaje de mano (candidate 5 of 7), seed:387ac499a990b41e.
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
