---
name: Reintersect Dashboard
description: Calm zinc operator UI where one violet signal marks the action that matters.
colors:
  violet-600: "#773aed"
  violet-700: "#6828d9"
  violet-500: "#9068f7"
  violet-300: "#c2b5fd"
  ink: "hsl(240 10% 3.9%)"
  paper: "hsl(0 0% 100%)"
  paper-soft: "hsl(0 0% 98%)"
  zinc-muted: "hsl(240 5% 88%)"
  zinc-muted-dark: "hsl(240 3.7% 15.9%)"
  hairline: "hsl(240 5.9% 90%)"
  text-secondary: "hsl(240 3.8% 46.1%)"
  text-secondary-dark: "hsl(240 5% 64.9%)"
  destructive: "hsl(0 72.2% 50.6%)"
typography:
  headline:
    fontFamily: "geist-sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.025em"
  title:
    fontFamily: "geist-sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.025em"
  body:
    fontFamily: "geist-sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  body-compact:
    fontFamily: "geist-sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: "geist-sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.35
  micro:
    fontFamily: "geist-sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.3
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
components:
  button-cta:
    backgroundColor: "{colors.violet-600}"
    textColor: "#ffffff"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-cta-hover:
    backgroundColor: "{colors.violet-700}"
  button-neutral:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper-soft}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-outline:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "40px"
  badge:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper-soft}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  menu-panel:
    backgroundColor: "{colors.paper-soft}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: "4px"
---

# Design System: Reintersect Dashboard

## Overview

**Creative North Star: "The Signal Room"**

Everything in the dashboard is deliberately neutral so that the few things that matter read as signals against silence: the one Reintersect Violet action on a surface, the team's own words, a live status dot, a shimmer that means work is happening. The chassis is zinc — near-black ink on white in light mode, near-white on near-black in dark mode (the shipped default) — and the interface holds its tongue so content and state can speak.

Character: quiet precision. Components are compact, bordered, and restrained; states shift by tone (muted washes like `bg-muted/50`, `data-[highlighted]:bg-muted/50`) rather than by ornament. Density is real — 13px body text in menus and metadata, 32px-tall sidebar rows — but softened by generous full-round pills and avatars. Motion is calm and purpose-bound: content reveals fade upward, shimmer means "in progress", and every shimmering element on screen sweeps in phase.

This system refuses two worlds: gradient SaaS glitz (no hero gradients, glassy glows, or decorative violet washes — violet is a signal, not a theme) and chat-app urgency theatre (no badges-everywhere, no unread-red alarm, no gamified accents; calm outranks stimulation).

**Key Characteristics:**
- Zinc-neutral chassis, dark-first (`.dark` ships as the SSR default; mode follows the system)
- One violet action per surface; focus rings and default controls stay neutral
- Flat surfaces separated by hairline borders and muted insets, not shadows
- Compact, bordered, tone-shifted components; `rounded-full` warmth against `rounded-md` precision
- Phase-synced shimmer as the universal "working" signal

## Colors

A monochrome zinc range carries the entire interface; Reintersect Violet appears only where action or life is.

### Primary
- **Reintersect Violet** (`violet-600`, hover `violet-700`): the single primary action on a surface — the canonical CTA is `bg-brand-600 text-white hover:bg-brand-700` (Tailwind `brand` ramp, 50–950). Auth and billing invert to rest-on-700/hover-600. Live status dots pair `brand-600` in light with `brand-300` in dark. The permalink highlight ring is the same voice (`--permalink-ring`).

### Neutral
- **Ink** (`ink`): foreground text in light mode and the page background in dark mode; also the `--primary` token, so default buttons, badges, and focus rings are neutral zinc, not violet.
- **Paper / Paper Soft** (`paper`, `paper-soft`): light-mode page and card ground; `paper-soft` is inverted-button text and the dark-mode foreground.
- **Zinc Muted** (`zinc-muted` light — a dashboard-specific deepening of the shared token so `bg-muted/50` insets survive; `zinc-muted-dark` dark): the dominant inset surface. `bg-muted` and its alpha ramp (`/30`–`/70`) are how regions, hovers, and highlights are made.
- **Hairline** (`hairline` light, `zinc-muted-dark` dark): every border via the global `* { border-color: border }` base; alpha steps (`border-border/70` most of all) soften structural frames.
- **Secondary text** (`text-secondary` light, `text-secondary-dark` dark): metadata, descriptions, group headings.

### Tertiary
- **Destructive Red** (`destructive`): destructive buttons, badges, and menu items only. Charts are monochrome greys (`--chart-1..5`), not colored.

### Named Rules
**The One Signal Rule.** Reintersect Violet marks at most one primary action per surface, applied as an explicit override (`bg-brand-600 text-white hover:bg-brand-700`) on top of neutral components. It is never a theme color, a background wash, or a decoration; its rarity is the point.

**The Neutral Ring Rule.** Focus rings are always `ring-ring` (neutral zinc). `ring-brand-*` does not exist in the codebase and must not be introduced.

## Typography

**Interface Font:** Geist Sans (committed; loading the font files is an open task — the stack currently falls through to `ui-sans-serif, system-ui`)
**Accent Serif:** Instrument Serif (loaded via the shared stylesheet but reserved for the marketing site; unused in the dashboard)
**Mono:** system mono stack (`font-mono`), for code, hashes, diffs, and terminal output

**Character:** a single quiet sans doing everything through size and weight, not family changes. Small sizes dominate; nothing shouts.

### Hierarchy
- **Headline** (600, 1.5rem, tight tracking): card titles and page-level headings; rare.
- **Title** (600, 1.125rem): dialog and sheet titles.
- **Body** (400, 0.875rem / `text-sm`): the default interface size — buttons, inputs, rows.
- **Body Compact** (400, 13px): the working second body size for dense surfaces — menus, metadata, activity rows. `text-[13px]` is a first-class citizen, not a hack.
- **Label** (500, 0.75rem / `text-xs`): menu items, badges, group headings, sidebar labels.
- **Micro** (500, 11px): timestamps, counters, fine print.

### Named Rules
**The Small-Type Rule.** Interface chrome tops out at `text-sm`; larger sizes belong to content headings and dialogs. When a surface needs an in-between voice, it uses 13px — not a new scale step.

## Layout

The shell is a fixed 18rem sidebar (dashboard override of the 16rem primitive default; 18rem on mobile sheets too) beside a single scrolling `<main id="main-content">` with `[scrollbar-gutter:stable]` and `overscroll-contain`. The sidebar collapses offcanvas below the `lg` breakpoint, where a 3.5rem topbar with a round trigger takes over. In the desktop (ToDesktop) shell, the sidebar goes transparent over the window material and the main pane gains a `border-border/70` frame.

There is no single enforced content container: reading surfaces sit at `max-w-3xl`/`704px`, wide operational pages at `max-w-screen-xl`/`1080px`, forms at `max-w-sm`. Page gutters are typically `px-4`–`px-8`. Spacing uses the default Tailwind scale; rhythm comes from `gap-6`/`gap-8` page stacks and `p-2` sidebar clusters. Sidebar rows are 32px (`h-8`), sub-rows 28px, controls 40px (`h-10`).

## Elevation & Depth

Flat by default. Resting surfaces are separated by hairline borders and muted washes — `shadow-none` is the most-used shadow token in the component library because primitives actively strip elevation. Depth is reserved for things that genuinely float above the page, plus a whisper of lift on cards.

### Shadow Vocabulary
- **Resting lift** (`shadow-sm`): Card and Frame panels only — a hint, not a float.
- **Floating reference** (`shadow-md`): tooltips, popovers, selects.
- **Floating heavy** (`shadow-lg`): dialogs, sheets, and the compact menu panel.

### Named Rules
**The Flat-By-Default Rule.** Surfaces are flat at rest; borders and `bg-muted` insets do the separating. A shadow asserts that an element floats above the page — nothing else earns one.

## Shapes

Bordered rectangles with an 8px base radius (`--radius: 0.5rem`), stepped to 4/6/8/12px. Three radii carry distinct meanings: `rounded-md` (6px) is the control radius (buttons, inputs, sidebar rows); `rounded-xl` (12px) is the panel radius (menus, frames, floating surfaces); `rounded-full` is the dominant shape overall — avatars, pills, badges, status dots, icon triggers — and is what keeps the dense zinc UI feeling human. Sharp corners are effectively absent.

## Components

Quiet precision throughout: compact, bordered, tone-shifted on interaction (`transition-colors` is the house transition), never ornamental.

### Buttons
- **Shape:** `rounded-md` (6px), `h-10 px-4 py-2` default, `h-9`/`h-11`/`h-10 w-10` for sm/lg/icon; `text-sm font-medium`; icons forced to 16px.
- **CTA:** the violet signal — neutral `Button` plus the canonical override `bg-brand-600 text-white hover:bg-brand-700` (disabled: `bg-brand-600/60 text-white/80`). Editors add a `border-brand-500` edge on compact save buttons.
- **Default:** neutral inverted (`bg-primary` — ink in light, near-white in dark) at 90% on hover.
- **Outline / Ghost / Secondary:** bordered paper, transparent-to-accent, and muted variants; state changes are background-tone shifts only.
- **Focus:** `focus-visible:ring-2 ring-ring ring-offset-2` — always neutral.

### Compact Menus (signature)
Dropdown, context, and menubar share one house system (`menuAppearance.ts`): a translucent inverted panel — `bg-primary-foreground text-primary`, `rounded-xl`, `border-card-foreground/15`, `shadow-lg backdrop-blur-lg backdrop-saturate-150` (dark adds `backdrop-brightness-75`) — with 12px `rounded-lg` items that highlight via `bg-muted/50`, 14px icons, and touch-scaled `max-md:` sizes. Destructive items go red-on-red-wash.

### Cards / Containers
- Cards are mostly `bg-background` + border; the `Card` primitive adds `rounded-lg shadow-sm`. `bg-card` is rare.
- **Frame/Frame.Panel** (signature container): a `bg-muted/[0.72] rounded-2xl p-1` tray holding `rounded-xl` bordered panels with a hairline inner highlight (`before:` 1px shadow, inverted per theme).
- Inset regions use the `bg-muted` alpha ramp rather than new surface colors.

### Inputs / Fields
- `h-10 rounded-md border-input bg-background px-3 py-2`, `text-base` on touch and `md:text-sm` on desktop; placeholder in secondary text; focus is the neutral ring; disabled at 50% opacity.

### Navigation (sidebar)
- Dashboard sidebar renders on `bg-background` (not the sidebar token), width 18rem, `lg` breakpoint. Rows: `h-8 rounded-md p-2 text-sm`, hover/active `bg-sidebar-accent` (a 40%-alpha zinc wash), active adds `font-medium`; icons 16px; badges are 20px tabular-nums chips pinned right. Group labels are `text-xs` secondary. In the desktop shell, hover deepens to `bg-muted-foreground/25`.
- A FAVORITES group sits above Circles and renders only while the member has at least one favourite (circle, person, or agent conversation), reusing the same row components. Rows reorder by pointer drag with a live FLIP preview and a 40% dimmed source; keyboard and touch reorder through the row menu's Move up / Move down; every row menu opens with a heart toggle (Add to favorites / Remove from favorites).
- Every sidebar group (Favorites, Circles, Agents, People) is a collapsible section: the uppercase label is the trigger, a 14px chevron at the label's right edge appears on hover and stays visible while collapsed, content animates with the shared `collapsible-up` / `collapsible-down` keyframes, and the collapsed set persists per user in local storage (`sidebarSections` preference).

### Identity (signature)
Avatars are `rounded-full` at `size-10` with three tiers: real image → Facehash generated face → initials; **Blobatar** renders deterministic per-id blob faces for agents/entities. Typing presence stacks up to three avatars.

### Working-State Motion (signature)
- **Shimmer**: text-clipped gradient sweep (2s linear, ~3ch band), globally phase-synced so every working element sweeps together; `Skeleton` uses the block variant. Reduced motion flattens it.
- **Reveals**: `message-reveal` (200ms ease-out, fade + 8px rise) and `chain-step-reveal` (500ms fade) for streamed content; collapsibles animate height over 200ms ease-out.
- **Pop-in text**: per-character rise with `cubic-bezier(0.34, 1.45, 0.64, 1)`, 24ms stagger, for hero moments only.
- **Permalink pulse**: a 5s inset violet ring locates linked content, then dissolves.

## Do's and Don'ts

### Do:
- **Do** reserve Reintersect Violet for the single primary action per surface, using the canonical string `bg-brand-600 text-white hover:bg-brand-700` (The One Signal Rule).
- **Do** separate resting surfaces with borders (`border-border`, often `/70`) and `bg-muted` alpha washes; save shadows for floating layers (The Flat-By-Default Rule).
- **Do** express interaction as tone shifts — `hover:bg-accent`, `data-[highlighted]:bg-muted/50` — with `transition-colors` (~150ms).
- **Do** use `rounded-md` for controls, `rounded-xl` for panels, `rounded-full` for anything identity- or pill-shaped.
- **Do** use shimmer (phase-synced) for in-progress states and `tabular-nums` for counters and timers.
- **Do** design dark-first; the app ships dark and follows the system.
- **Do** respect `prefers-reduced-motion` — every signature animation already degrades; new ones must too.

### Don't:
- **Don't** put violet on focus rings, backgrounds, gradients, or decoration — no `ring-brand-*`, no violet washes (The Neutral Ring Rule).
- **Don't** add shadows to resting surfaces or invent new elevation steps.
- **Don't** introduce new fonts or use Instrument Serif inside the dashboard; it belongs to marketing.
- **Don't** raise chrome type above `text-sm`; dense surfaces use 13px, not a new size.
- **Don't** manufacture urgency — no red unread badges, no attention animations outside the shimmer/reveal family.
- **Don't** theme by hand: colors go through the semantic tokens (`bg-background`, `text-muted-foreground`, …) so light/dark stay free; raw zinc hexes never appear in components.
