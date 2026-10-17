---
name: Reintersect Mobile
description: The web app's phone layout under native Liquid Glass chrome, where violet marks only the single primary action.
colors:
  primary: "hsl(240 5.9% 10%)"
  primary-dark: "hsl(0 0% 98%)"
  primary-foreground: "hsl(0 0% 98%)"
  brand: "#773aed"
  brand-dark: "#9068f7"
  brand-foreground: "hsl(0 0% 100%)"
  foreground: "hsl(240 10% 3.9%)"
  foreground-dark: "hsl(0 0% 98%)"
  muted-foreground: "hsl(240 3.8% 46.1%)"
  muted-foreground-dark: "hsl(240 5% 64.9%)"
  tertiary: "hsl(240 5% 64.9%)"
  tertiary-dark: "hsl(240 5% 34%)"
  background: "hsl(0 0% 100%)"
  background-dark: "hsl(240 10% 3.9%)"
  card: "hsl(0 0% 100%)"
  card-dark: "hsl(240 10% 3.9%)"
  elevated: "hsl(0 0% 100%)"
  elevated-dark: "hsl(240 5.9% 10%)"
  grouped: "hsl(0 0% 100%)"
  grouped-dark: "hsl(240 10% 3.9%)"
  cell: "hsl(0 0% 100%)"
  cell-dark: "hsl(240 10% 3.9%)"
  muted: "hsl(240 4.8% 95.9%)"
  muted-dark: "hsl(240 3.7% 15.9%)"
  secondary: "hsl(240 4.8% 95.9%)"
  secondary-dark: "hsl(240 3.7% 15.9%)"
  accent: "hsl(240 4.8% 95.9%)"
  accent-dark: "hsl(240 3.7% 15.9%)"
  border: "hsl(240 5.9% 90%)"
  border-dark: "hsl(240 3.7% 15.9%)"
  input: "hsl(240 5.9% 90%)"
  input-dark: "hsl(240 3.7% 15.9%)"
  destructive: "hsl(0 72.2% 50.6%)"
  face-pink: "#ec4899"
  face-amber: "#f59e0b"
  face-blue: "#3b82f6"
  face-orange: "#f97316"
  face-emerald: "#10b981"
typography:
  page-title:
    fontFamily: "SF Pro, Geist"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: "32px"
    letterSpacing: "-0.6px"
  section-title:
    fontFamily: "SF Pro, Geist"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: "28px"
  settings-title:
    fontFamily: "SF Pro, Geist"
    fontSize: "18px"
    fontWeight: 500
    lineHeight: "28px"
  body:
    fontFamily: "SF Pro, Geist"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "24px"
  label:
    fontFamily: "SF Pro, Geist"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: "20px"
  meta:
    fontFamily: "SF Pro, Geist"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "20px"
  description:
    fontFamily: "SF Pro, Geist"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "18px"
  section-label:
    fontFamily: "SF Pro, Geist"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: "16px"
    letterSpacing: "0.3px"
  caption:
    fontFamily: "SF Pro, Geist"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: "16px"
  mono:
    fontFamily: "Menlo"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "20px"
  ladder-largetitle:
    fontFamily: "SF Pro, Geist"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: "41px"
  ladder-title1:
    fontFamily: "SF Pro, Geist"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: "34px"
  ladder-title2:
    fontFamily: "SF Pro, Geist"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: "28px"
  ladder-title3:
    fontFamily: "SF Pro, Geist"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: "25px"
  ladder-headline:
    fontFamily: "SF Pro, Geist"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: "22px"
  ladder-body:
    fontFamily: "SF Pro, Geist"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: "22px"
  ladder-subhead:
    fontFamily: "SF Pro, Geist"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: "20px"
  ladder-footnote:
    fontFamily: "SF Pro, Geist"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "18px"
  ladder-caption1:
    fontFamily: "SF Pro, Geist"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: "16px"
rounded:
  md: "8px"
  lg: "10px"
  card: "12px"
  sheet: "16px"
  panel: "20px"
  banner: "22px"
  reply: "24px"
  glass: "24px"
  full: "9999px"
spacing:
  gutter: "16px"
  reply-inset: "12px"
  post-stack: "24px"
  settings-group: "32px"
  row-compact: "44px"
  row-regular: "52px"
  row-settings: "56px"
components:
  post-title:
    textColor: "{colors.foreground}"
    typography: "{typography.page-title}"
    padding: "0 16px"
  decision-card:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.card}"
  reply-card:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.reply}"
    padding: "10px 12px"
  composer-pill:
    rounded: "{rounded.glass}"
    padding: "6px"
  send-button:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.brand-foreground}"
    rounded: "{rounded.full}"
    size: "32px"
  settings-card:
    backgroundColor: "{colors.background}"
    rounded: "{rounded.card}"
  settings-row:
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
    padding: "0 16px"
    height: "56px"
  settings-row-pressed:
    backgroundColor: "{colors.muted}"
  settings-section-label:
    textColor: "{colors.muted-foreground}"
    typography: "{typography.section-label}"
  settings-value-picker:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.foreground}"
    typography: "{typography.description}"
    rounded: "{rounded.md}"
    padding: "0 10px"
    height: "36px"
  input:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "44px"
  settings-button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "40px"
  settings-button-outline:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "40px"
  button-capsule-primary:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.brand-foreground}"
    typography: "{typography.ladder-headline}"
    rounded: "{rounded.full}"
    padding: "0 20px"
    height: "50px"
  list-row:
    textColor: "{colors.foreground}"
    typography: "{typography.ladder-body}"
    padding: "11px 16px"
    height: "44px"
  list-row-pressed:
    backgroundColor: "{colors.accent}"
  unread-badge:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.brand-foreground}"
    typography: "{typography.ladder-caption1}"
    rounded: "{rounded.full}"
    padding: "0 6px"
    height: "20px"
  avatar-person:
    rounded: "{rounded.full}"
    size: "40px"
  logo-workspace:
    rounded: "7px"
    size: "28px"
  filter-chip:
    textColor: "{colors.muted-foreground}"
    rounded: "{rounded.full}"
    padding: "0 12px"
    height: "32px"
  filter-chip-selected:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.full}"
    padding: "0 12px"
    height: "32px"
  sheet-confirm:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.brand-foreground}"
    rounded: "{rounded.full}"
    size: "44px"
  sheet-close:
    textColor: "{colors.foreground}"
    rounded: "{rounded.full}"
    size: "44px"
  empty-state:
    textColor: "{colors.muted-foreground}"
    padding: "64px 40px"
---

# Design System: Reintersect Mobile

## Overview

**Creative North Star: "The Dashboard Under Glass"**

The phone app is the web app at phone width, wearing native iOS chrome. Everything below the navigation bar should look like `apps/dashboard` does on a phone: the same structure and hierarchy, the same components, the same lucide icons, the same copy keys, the web's type stack (SF Pro, with Geist where SF Pro is unavailable) and the web's zinc neutrals. `font-sans` resolves to the iOS system font (SF Pro) and to Geist on other platforms; code that sets a family directly uses `SANS_FONT_FAMILY` from `@reintersect/ui-react-native`, never a literal. Divergence from the web is the bug. When a surface is rebuilt, its reference is the matching web component in `apps/dashboard/src/lib/components/**`, and that component's Tailwind sizes, radii, borders and icons carry over class for class wherever NativeWind supports them.

The frame around the content stays native and Liquid Glass: native stack headers with the glass back button and `Stack.Toolbar` items and menus, the floating Liquid Glass tab bar with its detached search circle, UIMenus through zeego, native sheets, and the native soft scroll edge effect under every transparent header. The PWA's own top bar (sidebar toggle, search, compose row) is never reproduced; the native header and its toolbar replace it. This direction replaced the earlier fully native design (SF Pro, SF Symbols, iOS semantic colours, inset-grouped settings) on 2026-10-03.

**Rebuild status.** The post view (`app/(app)/conversation/[id].tsx` and `components/posts/**`) and settings (workspace and circle settings, through `SettingsScaffold` and `components/settings/**`) are rebuilt to web parity. Home, the circle feed and hero, Inbox, Agents, DMs, Search, the new-conversation composer, calls and onboarding still use the earlier native-styled layouts (edge-to-edge rows, the iOS text-style ladder, native large titles), with lucide icons, the SF Pro type stack and the zinc tokens already applied. Those screens move to web parity one surface at a time; until a screen is rebuilt, edit it in its current idiom rather than mixing the two within one screen.

**Key Characteristics:**
- Web structure, sizes, borders and icons below the header; native Liquid Glass chrome above and around it
- Geist for everything React Native draws; UIKit draws native chrome text in the system font
- lucide everywhere: React components in content, generated template PNGs in native chrome
- The web's zinc neutrals in light and dark, plus one violet tint for affordance, selection and unread
- Round people, rounded-square workspaces, bare circle emoji, still Blobatars for agents

## Colors

The web's zinc neutrals (`config/tailwind-config/styles.css`), including the web's near-black `primary`, plus one violet accent (`brand`) for the few places the phone tints.

### Primary
- **Primary** (`primary`, `primary-dark`): the web's near-black (near-white in dark), for the default `Button` fill and header tints. Never use it as an accent.
- **Reintersect Violet** (`brand`, `theme.brand`, `bg-brand-500/600`, `text-brand-600 dark:text-brand-400`): the accent (#773aed light, #9068f7 dark). It marks only: the one primary action on a screen or sheet, the prominent glass confirm in a sheet header, the composer send button, switch on-tracks, the text caret and selection, and highlights (`bg-brand-500/[0.08]` for the reply thread you are answering, `bg-brand-500/15` for a text-reaction highlight). Text buttons, row actions, links in settings, counts and selected chips are neutral. `BRAND` and `BRAND_DARK` in `packages/ui-react-native/lib/themeTokens.ts` are the literal spellings for native APIs that need a colour value. Reaction chips never take the tint: their colour comes from the emoji itself.

### Neutral
- **Foreground** (`foreground`, `foreground-dark`): primary text, titles, row labels.
- **Muted Foreground** (`muted-foreground`, `muted-foreground-dark`): timestamps, descriptions, counts, section labels, timeline lines, and the default icon tone (`tone="secondary"`).
- **Tertiary** (`tertiary`, `tertiary-dark`): a zinc mid-tone for empty-state glyphs, an unset subscription bell, placeholders and chevrons on earlier layouts.
- **Background** (`background`, `background-dark`): every screen. White in light, zinc 950 in dark.
- **Card** (`card`, `card-dark`): the decision card and other web cards. It equals the background, as on the web, so cards read through their border.
- **Elevated** (`elevated`, `elevated-dark`, `bg-elevated`, `theme.elevated`): the surface of anything that sits above the page: sheets, popovers, toasts and lifted context-menu previews. White in light (same as the page), zinc 900 in dark, one step above the zinc 950 page, as iOS elevates presented surfaces. `popover` carries the same value. Native APIs that only parse rgb or hex take `hslToRgb(theme.elevated)`.
- **Grouped / Cell** (`grouped`, `cell`): kept so earlier layouts compile, now equal to background and card. New work uses `background` and `card`.
- **Muted** (`muted`, `muted-dark`): reply cards at 50%, pressed rows, chips at rest, inline panels and Home banners on earlier layouts.
- **Secondary** (`secondary`, `secondary-dark`): settings value pickers and count badges, as on the web.
- **Accent** (`accent`, `accent-dark`): the pressed fill on earlier `ListRow`s and the toast fill. It now equals muted.
- **Border / Input** (`border`, `input`): card outlines, reply card edges, row dividers, the post divider and input strokes.

### Tertiary
- **Destructive** (`destructive`): the web's red, in both modes, for destructive menu items, destructive action rows and validation errors only.
- **Identity palette** (`face-*`): the five facehash hues that colour generated faces, Blobatar heads and workspace-initials fallbacks. They belong to identity rendering only.

### Named Rules
**The One Primary Rule.** Reintersect Violet appears once per screen or sheet for the single primary action (the sheet's prominent confirm, the composer send, the one filled primary button), plus switch on-tracks, the caret and selection, and thread and text highlights. `primary` is near-black and is never an accent. Everything else follows the web's neutrals: "Skip for now", "Browse all connectors" and "Add members" are foreground text (`Button variant="ghost"` or a neutral row), tertiary actions are muted, "3 replies" style counts are muted, selected chips and segments use the web's `bg-muted` + `border-foreground/20` treatment, and row icons are `tone="label"` or `secondary`. A leading glyph that only labels a row, a status icon, a call tile or a quote rule stays neutral. Bruno flags every extra violet element as a bug.

**The Web Token Rule.** Use the web's class for the same element (`bg-background`, `bg-card`, `bg-muted`, `border-border`, `text-foreground`, `text-muted-foreground`) so light and dark stay correct for free; sheets and other raised surfaces use `bg-elevated`, never `bg-background`. Raw hex appears only in the identity palette and the `BRAND` literals. A `brand-*` class appears only where the matching web element uses that exact class (the reply send button, the live call dot), with the web's dark variant when it has one.

## Typography

**Interface Font:** Geist, embedded at weights 400, 500, 600 and 700 with italics through the `expo-font` config plugin in `apps/mobile/app.json`. NativeWind's `font-sans` resolves to Geist (`packages/ui-react-native/preset.js`), and the shared `Text` and `Input` apply it.
**Mono:** Menlo, for code blocks and facehash initials.
**Native chrome:** header titles, tab labels, UIMenus, alerts and native sheet headers are drawn by UIKit in the system font. Geist covers everything React Native renders.

**Character:** one family, as on the web, with hierarchy from Tailwind sizes and weight.

### Hierarchy (rebuilt surfaces)
- **Page title** (600, 24/32, -0.6px tracking, `font-semibold text-2xl`): the post title and the settings index heading.
- **Section title** (600, 18/28, `font-semibold text-lg`): the post's Activity header.
- **Settings title** (500, 18/28, `font-medium text-lg`): the in-content heading of a settings page, with its description in muted `text-sm` and a divider below.
- **Body** (400, 16/24, `text-base leading-6`): reply bodies. Input text is 16pt with no line height (`text-[16px]`, see The Field Text Rule).
- **Label** (500, 14/20, `font-medium text-sm`): settings row labels, field labels, button labels, the post author's name.
- **Meta** (400, 14/20, `text-sm`): activity counts, helper text and footers.
- **Description** (400, 13/18, `text-[13px] leading-[18px]`): settings row descriptions and value pickers; timeline lines use 13/16.
- **Section label** (600, 12/16, 0.3px tracking, uppercase, `text-xs`): settings index group labels only.
- **Caption** (400, 12/16, `text-xs`): the post author's role line and small meta.

### Earlier layouts
Screens not yet rebuilt still set text on the iOS style ladder (`text-largetitle` through `text-caption2`, defined in `packages/ui-react-native/preset.js`), now rendered in Geist. The shared `Text` defaults to `text-body` (17/22), so a rebuilt surface always sets its web size explicitly. `cn` in `@reintersect/ui-react-native` registers the ladder with tailwind-merge so a size class and a colour class never cancel each other.

### Named Rules
**The Web Size Rule.** A rebuilt surface uses the web's class on the same element (`text-xs` 12, `text-sm` 14, `text-base` 16, `text-lg` 18, `text-xl` 20, `text-2xl` 24, `text-3xl` 30) and the web's arbitrary sizes where the web uses them. Ladder classes and web sizes never mix within one rebuilt surface.

**The Geist Rule.** Every string React Native renders is Geist. A raw `react-native` `Text` or `TextInput` carries `font-sans` in its `className`, or is replaced by the shared `Text` or `Input`. Weights stay at 400, 500, 600 or 700 because no other weight is embedded.

**The Field Text Rule.** A `TextInput` never carries a line height (`text-base`, `text-body`, `text-sm` and every `leading-*` include one). iOS applies a single-line field's line height as paragraph spacing above the glyphs, so text and placeholder sit low. Geist's metrics already centre cap height in its natural line box, so `font-sans text-[16px]` in a fixed-height (`h-11 py-0`) field is optically centred. Text beside the field (a "/" prefix, a unit) uses the same size with no line height so it shares the baseline. `Input`, `Textarea` and `TextField` do this; raw `TextInput`s copy it.

**The Reading Size Rule.** Text scales with the user's reading size. Never set `allowFontScaling={false}`; cap with `maxFontSizeMultiplier` only inside fixed geometry such as avatar collages. Containers around text use minimum heights (`min-h-11`, `min-h-14`), not fixed heights.

## Layout

The phone is a single column inside the safe area. Scroll views under the transparent native header use `contentInsetAdjustmentBehavior="automatic"`, so content starts under the header. Screens never pad themselves for the status bar except the circle hero, whose banner deliberately runs under it.

- **Gutter:** 16pt (`px-4`) on the post blocks, settings headings, cards and rows. Reply cards sit 12pt from the screen edges (`px-3`).
- **Post view:** blocks stack 24pt apart (`gap-6`) from a 16pt top, and the replies list clears the floating composer.
- **Settings:** groups sit 32pt apart (`mt-8`), cards 16pt from the edges, rows at least 56pt tall (48pt for compact `SettingsItem` rows) with 16pt horizontal padding, and fields 24pt apart.
- **Earlier layouts:** feeds and Home are full-bleed rows on the 16pt gutter with no separators, compact rows at least 44pt and regular rows 52pt, with the unread dot in the left gutter. Home stays hidden until the above-the-fold queries settle. Feeds end with the bottom safe area plus `useTabBarInset()`, the room for the floating tab bar and, on circle feeds, its compose strip.
- **Composers:** the reply composer floats at the bottom over the list's soft bottom scroll edge, tracking the keyboard frame. While the editor is focused, a full-width formatting bar rides on top of the keyboard: it comes out from behind the keyboard as it rises and the pill rises with it, so nothing jumps on focus. With a hardware keyboard, where no keyboard rises, the bar and pill slide up to rest above the bottom safe area instead. The new-conversation composer is a native modal. In circle chat the Agreed nudge is the top section of the composer pill, not a card above it: its text starts 12pt in like the placeholder, its buttons end 4pt in like the send button, and a full-width 1pt `bg-border` line separates it from the editor. A swipe reply is styled the same way and sits directly above the editor (below the nudge when both are present): a 14pt `CornerUpLeft` glyph and "Replying to {name}" in medium `text-sm`, the snippet or attachment count on a muted line under it, the clear `X` ending 4pt in, and the same 1pt line. The pill grows upward to fit them. Each section arrives and leaves through `Presence`, whose slot height is a Reanimated style (`progress` times the measured height, held content on exit) driven on the UI thread, so the glass resizes from the first frame without waiting for a JavaScript render. Reanimated's layout updates still queue behind a busy React commit, so in a debug build the collapse on send or on the clear `X` holds for about 100ms after its first frame and then finishes in one step; release builds have a far shorter commit. After a send the list keeps the pre-send composer height until the new row is in the list, so the collapse and the row change the list once. In a chat screen the keyboard, the formatting bar and the hardware-keyboard dock move the pill and the transcript together through one UI-thread value (`ChatKeyboardScreen`), so the transcript's end rides on the pill; opening a chat circle with the composer focused slides the keyboard in with the incoming screen, with the pill and transcript already raised on the first frame.
- **Devices:** iPhone is the acceptance target; the same components, lucide components and PNG icon set keep layouts compatible with Android.

### Named Rules
**The No Top Bar Rule.** Nothing under the native header recreates the PWA's top bar or a header of its own. A rebuilt screen's identity is its in-content heading, and the native title appears only once that heading scrolls under the bar.

## Elevation & Depth

Depth comes from borders and material, not shadows. Rebuilt surfaces are flat and outlined as on the web: settings cards, the decision card, reply cards and inputs are defined by a 1px `border-border` stroke on the background, and pressed rows take the muted fill. The only floating layer is Liquid Glass, and it comes from the system: navigation bars, toolbar items, menus, search bars, and `GlassSurface` (an `expo-glass-effect` regular `GlassView`) for the tab bar, its search circle and the circle compose strip, the reply composer pill, the formatting bar, the next-thread button and agent prompts. Where Liquid Glass is unavailable, `GlassSurface` falls back to a 40-intensity system blur with a hairline edge, then to `card` at 85%. In light mode `GlassSurface` also draws a 0.5pt ring and a soft 16pt shadow, the one shadow in the app, because pale glass on a white page otherwise has no edge; dark mode has neither. Presented surfaces (sheets, popovers, lifted context-menu rows) sit on `elevated`, one step above the page in dark.

Where content meets chrome, the edge is the system's: every bar uses the native iOS 26 soft scroll edge effect, never a drawn blur, scrim or fade. `useNativeHeaderOptions` sets the screen's `scrollEdgeEffects` to soft at the top and bottom, and floating React Native chrome wraps itself in the local `ScrollEdgeEffect` module, so the list's soft edge renders behind the reply, DM and circle chat composers, agent prompts and the tab bar and rises with the keyboard. The effect appears only while content is under a bar, so headings at rest are never blurred. Every transparent header adds a floating soft depth region: a 40pt `ScrollEdgeEffect` band directly under the bar (`CHAT_HEADER_BLUR_DEPTH`, in `components/native/scrollEdge.ts`) that carries the soft edge deeper, so text just below the title is unreadable once it scrolls there. Every band is `HeaderEdgeDepth` (`components/native/HeaderEdgeDepth.tsx`), rendered after the list: `ChatList` draws it for circle chat, DMs and the pane, and the other screens render it themselves: Home, Activity, Settings, the post view, agent chat, posts circle feeds and app streams (through `CircleScreenChrome`, hidden over the hero), call recaps and the chat archive. Nothing sits in the band at rest: its optional `depth` (0 to 1) drives its opacity and slides it up under the bar, so the band is absent while the list rests at the top and fades in as it moves down to full depth over the first 40pt of scroll. `useHeaderEdgeScroll` (`components/native/useHeaderEdgeScroll.ts`) supplies that depth from the list's offset on the UI thread through Reanimated's `useScrollOffset`; a screen attaches the hook's callback ref to its scroll view (forwarding any ref it already owns) and keeps its own `onScroll`. Activity, Home, Settings, the post view and call recaps use it, and the pane derives its depth from the offset it already tracks. Without `depth` the band stays on: circle chat, DMs, agent chat and the chat archive are bottom-anchored and open with content already under the bar (`ChatList`'s `CHAT_EDGE_SLOT` spacer keeps the first message clear at the top of history), and circle feeds hide the edge over the hero instead. Large-title screens (Search, Agents, All circles, All people, the legacy Inbox) have no band yet, because their header height changes with scroll and a fixed band would blur rows that are visible once the title collapses. In the conversation pane the band follows the scroll, so its header block (title, summary, status row) is sharp at rest at its natural position, and once the block's bottom scrolls into the band the circle pill in the navigation bar crossfades (opacity only, 200ms, instant under Reduce Motion) into a two-line conversation pill (`PaneHeaderPill`: status icon and title over the circle's emoji and name), and back again when the block returns. Resolve, Execute and Call live first in the pane's `···` menu. A programmatic scroll (jump to a reply, an anchored thread, a scroll target) lands its target `SCROLL_EDGE_CLEARANCE` (48pt) below the bar edge, clear of the effect. The circle banner carries a dark gradient under the status bar and fades into the background at its foot; while it sits under the bar, `CircleScreenChrome` hides the top edge.

### Named Rules
**The System Glass Rule.** Glass is never hand-rolled with blur and borders when a native bar, toolbar or `GlassView` can supply it, and a Reanimated opacity animation never wraps a glass view (it breaks the material in every descendant).

**The Flat Rest Rule.** No shadows on resting surfaces.

**The Blur Rule.** Every bar that floats over content blurs what scrolls under it with the native soft scroll edge effect (`scrollEdgeEffects` or `ScrollEdgeEffect`), deep enough under every transparent header (the 40pt depth band) that text under the title cannot be read, and nothing is blurred at rest. The band fades progressively from the bar, never a hard-edged block. A bar never gets a hand-made `BlurView`, gradient or scrim.

## Shapes

Rebuilt surfaces use the web's radii: 12pt (`rounded-xl`) for settings cards and the decision card, 24pt (`rounded-3xl`) for reply cards, which join into one bordered column across a thread, and 8pt (`rounded-md`) for inputs, settings buttons and value pickers. `--radius` is 0.625rem, so `rounded-lg` is 10pt. The glass composer pill and formatting bar are 24pt capsules, the send button and next-thread button are circles.

Earlier layouts keep their shapes: 16pt bottom-sheet tops, 20pt inline panels, 22pt Home banners, capsule buttons and chips, and the continuous corner curve (`borderCurve: "continuous"`) on their banners, pills and logos.

Identity has its own geometry. People are always round. Workspaces, Slack teams, org logos and app-stream authors are rounded squares (7pt at 28pt, 10pt at 40pt, 18pt at 80pt). Agents are round Blobatars. Circle emoji are bare glyphs with no tile, ring or background behind them.

### Named Rules
**The Shape Identity Rule.** Round means a person, a rounded square means a workspace or an app, a bare emoji means a circle. Never box a circle emoji and never round off a workspace.

## Components

Content components follow the web; chrome components follow the platform.

### Icons
- **In content:** `Icon` from `components/native/Icon.tsx` takes a lucide component from `lucide-react-native`: `<Icon icon={SmilePlus} size={20} tone="secondary" />`. Tones are `label`, `secondary` (default), `tertiary`, `tint`, `destructive` and `onTint`, or pass `color`. Stroke width defaults to 2, the web default. Web `size-4` is 16, `size-5` is 20.
- **In native chrome:** `Stack.Toolbar` items, zeego menus and `NativeSheet` actions need images, so they use `NATIVE_ICONS` from `lib/nativeIcons.generated.ts`, keyed by lucide kebab-case name (`NativeIconName`). The PNGs are black and must render as templates to take the tint (see "Icons" under Native constraints in `docs/apps/mobile.mdx`).
- **Choice:** the same lucide icon the web uses for the same action. SF Symbols are not used anywhere.

### Navigation chrome
- **Stack headers:** every stack uses `useNativeHeaderOptions`: transparent headers, no shadow lines, the minimal Liquid Glass back button, titles in the foreground colour and every header item in the tint. Titles are set through `Stack.Screen` options; `Stack.Title` is never used because it drops the title colour.
- **Titles:** rebuilt screens show an in-content heading, and the bar title follows the scroll instead of flipping at a threshold: `useScrollRevealHeader` gives the screen a `headerTitle` (`ScrollRevealTitle`, system 17pt semibold, one line) whose opacity and 6pt rise track the heading's last 32pt sliding under the bar, reversing continuously (Reduce Motion keeps the opacity and drops the rise). The native `title` is still set, so the back button's history menu names the screen, and VoiceOver skips the bar title until it is half shown. The settings index, circle settings and call recaps use it; settings sub-screens keep the plain native title from the push. Inbox, Agents, Search, Drafts and the workspace picker still use native large titles. Home has no title: the toolbar workspace switcher is its identity.
- **Circle and DM title pill:** circle chat and its views, the conversation pane, DMs, posts circles and the post view carry their identity in a left-aligned Liquid Glass pill beside the back button (`HeaderTitlePill`, a `Stack.Toolbar.View` in the shared glass, like the Home workspace switcher), never a centred title. The pill holds the circle emoji (or the DM partner's 28pt avatar with presence), the name in semibold 17pt truncating at a word, then an optional muted `·` detail (the view label, the Activity reason, the DM waiting chip or status) and a 14pt `ChevronDown` when it opens a menu. Circle chat's pill opens the view menu, the pane's and the post view's return to the circle, and a DM's opens the context sheet. The screen keeps a real, transparent native title (`useScrollEdgeTitle`) so the back button's history menu names it and the bar still blurs. On posts circle feeds and app streams the pill is scroll-revealed with its own glass: hidden over the hero, its glass materialises and its contents fade in over about 34pt as the hero title slides under the bar, and the scroll reverses it continuously.
- **Toolbars:** header actions are `Stack.Toolbar` buttons and menus with lucide images (`settings`, `square-pen`, `ellipsis`, `bell`), always with `iconRenderingMode="template"`. Grouped options are `Stack.Toolbar.Menu` sections with checkmarks and destructive items at the end. The composer's post action is a prominent `send` button.
- **Stable chrome:** every toolbar item a screen can show is declared on its first render and gated with `disabled` while its data loads, never `hidden` or a conditional mount (`hidden` stays only for static platform capabilities). A `Stack.SearchBar` is never mounted because data arrived: it mounts with the screen or the pane, or the decision is made once from preloaded counts. Title pills render on frame one from the route id (the agent Blobatar, the DM partner's avatar) and fill their name in; a pill re-fitting a long name reuses the word cut it settled on last time for the same width. A caller that already holds a pushed screen's identity remembers a route seed (`lib/routeSeeds.ts`) under the route id just before it pushes: the conversation pane's circle (Activity, Home lines, Search, circle chat) and an agent chat's title and type (agent rows, favourites, Activity, Search). The destination renders its pill and toolbar from the seed until the live row arrives, then forgets it.
- **Home toolbar:** the left item is the workspace switcher: a 28pt rounded-square logo, the workspace name in semibold, and a 14pt `ChevronsUpDown`, opening a UIMenu with `check` on the active workspace. The right items are Settings and New conversation.
- **Tab bar:** a floating Liquid Glass pill in the Linear style (`components/tabBar`), icon-only, with Home (`house`), Inbox (`inbox`, with a violet unread badge capped at 99+) and Agents (`bot`, labelled with the workspace's agent noun) by default, a "More" handle (`ellipsis`), and the detached glass search circle (`search`) on its right. The selected tab is foreground on a single soft `bg-foreground/[0.08]` selection capsule (12% in dark); the rest are muted. One continuous drag runs the whole bar: sideways it slides that one capsule under the finger from tab to tab and onto the handle with a selection haptic per slot, rising off the pill's top edge springs the same glass into a menu above it, and coming back down closes the menu and returns to the tabs, all without lifting. Releasing on a tab or a row opens it; releasing on the handle or the current tab doesn't navigate, and the capsule springs back. Tapping the handle also opens the menu: Drafts, Settings, then the account-synced pins (circles with their emoji, people with their avatar, favourited agent chats with their Blobatar), then "Edit tab bar". Sliding the finger highlights each row with a selection haptic and releasing opens it. "Edit tab bar" opens a native sheet with "In the bar" and "In the menu" in one drag list; the bar holds two to four entries and Home never leaves it. The layout is device-local per user and workspace. The bar follows iOS's `hidesBottomBarWhenPushed`: it never moves. When a screen is pushed over the tabs (chats, DMs, agent chats, the pane, Settings, Search) its icons, labels and capsule vanish at once and the glass dematerialises in place; on a pop or a back swipe the complete bar is there on the first frame, and a cancelled swipe holds it briefly before it dissolves again. On a circle feed, a glass strip above the bar holds "Start a conversation in {circle}". Tapping the search circle morphs Apple's own Liquid Glass, not a drawn copy: a SwiftUI `GlassEffectContainer` takes over the bar's shapes on the frame of the tap, the pill merges into the search field as it stretches from the circle and the X circle splits off its end, and the overlay hands off to Apple's search field docked in the native bottom toolbar at identical geometry, focused. The return button plays it in reverse through the same container: the X merges back, the field shrinks into the circle, the return circle grows into the pill with its selection capsule, the other tab icons fade in inside it, and the real bar replaces the overlay on the frame the morph comes to rest. Reduce Motion cross-fades instead.

### Post view (rebuilt, signature)
The native header carries the circle's emoji and name in the left glass title pill (tapping it returns to the circle), with the `bell`/`bell-off` subscription toggle and the `ellipsis` post menu as Liquid Glass `Stack.Toolbar` items (Bruno moved these back to the chrome and dropped the web's breadcrumb, 2026-10-03). The screen renders this chrome itself (`PostToolbar` in `LegacyConversationScreen`), with the pill taken from `posts.reference`, so it rides the push; the bell and menu are declared from the first render and stay disabled until the post loads. Below it, top to bottom, as on the web: the author row (avatar, name in medium `text-sm` with role chip, role line in `text-xs`, relative time); the title as a page title; the decision card (`rounded-xl border bg-card`, with a faint violet edge while a decision run is in progress and the selection wash when a link targets it); the body; agent runs and resources; the Calls block; the action row (`SmilePlus`, `Gavel`, `Bot`, `Phone` in 40pt round hit areas); a 1px divider; then the Activity header with its facepile and count. Below it, timeline lines (13pt muted text on a 1px connector) interleave with reply cards: `rounded-3xl` bordered cards on `bg-muted/50`, joined into one column per thread, with replies in `text-base`. Blocks inside a reply (reference cards, embeds, polls, agent blocks, tables, text-reaction markers) take the reply card's own surface with `card-foreground/15` edges, as the web's `--thread-surface` does, through the `surface: "thread"` content option; they never paint `bg-background` on the card. The composer at the bottom is a Liquid Glass pill with the `Paperclip` attach menu on the right beside an always-visible 32pt `ArrowUp` send button (plain glass while the draft can't send, violet once it can); above it sits a reserved one-line typing slot (the indicator fades in and out inside it, so the composer never grows for it), and above that a floating row that never moves the list holds the 40pt glass next-thread button (`ChevronDown`) when replies exist or, right after a send, the glass "View reply" pill; both materialise in place. The focused editor brings the full-width glass formatting bar. The PWA's top bar is not reproduced: the post view's header carries only the glass back button.

### Settings (rebuilt)
- **Scaffold:** `SettingsScaffold` and `SettingsList` render the in-content heading; on index screens the bar title fades in with the scroll as the heading slides under the bar (see Titles). The settings index uses the page-title heading; other pages use the settings title with a muted description and a divider below, or (with `divider={false}`) a semibold `text-xl` title with a 13pt description and no divider. Circle settings pass their own `heading`.
- **Group labels:** uppercase `text-xs` semibold muted labels (`SettingsGroupLabel`) appear on the settings index only. Other pages head their groups with a medium 15pt label (`SettingsSectionLabel`, `InsetGroup` header).
- **Cards:** `SettingsCard` and `InsetGroup` are outlined `rounded-xl border` cards 16pt from the edges, on the screen background, with full-width 1px row dividers and muted `text-sm` footers.
- **Rows:** `SettingsRow` (16pt lucide icon or emoji, medium `text-sm` label, optional 13pt description, detail, lock, count badge, 16pt `ChevronRight`); `SettingsItem` for `ListRow`-shaped rows inside cards; `SettingsValueRow` (a `rounded-md bg-secondary` picker with a `ChevronDown` that opens a UIMenu); `SettingsActionRow` (tint or destructive label); `GroupedSwitchRow` (native `Switch` on a tint track); `GroupedCheckRow` (single choice with a `Check` and a selection haptic).
- **Fields:** `SettingsField` stacks a medium `text-sm` label, a bordered `Input`, then muted helper text or a destructive error. Where the web settings page puts fields inside an outlined card (Profile: name, title, bio, links, contact), the phone does too: bordered inputs sit inside the `SettingsCard` with the card's 16pt padding and full-width dividers between groups, for web parity (Bruno, 2026-10-13).
- **Buttons:** `SettingsButton` uses the web's button shape: `rounded-md`, 40pt (32pt small), in default (violet), outline, secondary and destructive variants.

### Lists (earlier layouts)
- **Section header (`ListSection`):** a 44pt row with the title in bold Title 3 on the 16pt gutter, 20pt above. Collapsible sections add a tinted disclosure chevron and a selection haptic.
- **Row (`ListRow`):** separators are 1pt `border` lines (hairlines read as invisible), only in grouped lists, never in plain feeds. Transparent at rest, `accent` while pressed, with a leading column (avatar, icon or bare emoji), a ladder-body title (semibold when unread), an optional subhead subtitle, trailing content and an optional tertiary `ChevronRight`.
- **Feed rows:** conversation previews, notification rows and messages are full-bleed rows with an avatar column, a meta line, a two-line title, then meta and reactions. Agent conversations mirror the web's All agents rows instead: a status glyph, the title with its unread mark, the outcome line, the share faces, a compact time and an always-visible "…" menu. Long press opens a native context menu.
- **Context menus:** `NativeContextMenu` wraps a row in a zeego UIMenu with lucide template images and a haptic on open. The lifted row sits on a 16pt rounded `elevated` card (white in light, zinc 900 in dark), so the row it wraps must not paint its own `bg-background`. Feed previews and draft cards clamp with an alpha mask, never a painted gradient, so the fade matches the page, the pressed fill and the lifted card. Menu icons follow the label colour (white in dark) and destructive icons are red, because both components pass an explicit tint (`menuIconStyle`). `NativeDropdown` opens on a single tap of any trigger, including a plain `View`. Inbox rows swipe from the leading edge to toggle read and from the trailing edge to archive. Chat swipe-to-reply: a muted 32pt chip follows the row in; at 56pt it fills swipeAction with a white glyph and grows to 1.1; light impact.

### Buttons
- **Shared `Button`:** capsules on native (`rounded-full`), pressed at 70% opacity, disabled at 40% (a disabled control keeps its variant and only fades, never turns into a grey fill). `default` is the web's near-black `primary` fill; `brand` is the violet fill with a white semibold label, for the single primary action, at 50pt (36pt small, 54pt large, 44pt icon). `outline` is bordered on the background with a foreground label (the web outline), `secondary` is the muted fill with a foreground label, `ghost` and `link` are a foreground label alone, `destructive` is the red fill. Text actions ("Skip for now") are `ghost`; a tertiary text action puts `text-muted-foreground` on its label.
- **Rebuilt surfaces** use the web's `rounded-md` shape (`SettingsButton` in settings).
- **Header actions** are toolbar buttons, not in-content buttons.

### Inputs / Fields
- **Text input:** the shared `Input` is bordered as on the web: 44pt, 1px `border-input`, transparent fill, `rounded-md`, 12pt horizontal padding, 16pt Geist with no line height and a muted placeholder, optically centred (The Field Text Rule); read-only at 50% opacity. No focus ring: the cursor is violet and is the focus signal.
- **Multi-line:** `Textarea` and `TextField multiline` keep a 96pt minimum height through an inline style as well as the class, so a box never collapses to a line in either theme; text starts top-left with 12pt padding.
- **Form fields:** `FormField` (`components/native/FormField.tsx`) puts a medium 15pt label 8pt above the control and a 13pt muted helper or destructive error 8pt below it; the error belongs under its own field. `TextField` (`components/native/TextField.tsx`) is the bordered box with `prefix`, `leading`, `trailing` and `invalid`. Forms never put a field box inside another bordered card, except settings cards that mirror a web card holding fields (see Settings).
- **Search:** prefer `Stack.SearchBar` wherever the screen has a native header.

### Chips and badges
- **Reaction chips:** capsules with the emoji and a semibold tabular count, washed in the emoji's own gradient from the shared emoji colour maps (`@reintersect/effect/emojiColours/maps`; custom emoji carry their own map) at 20% at rest and 30% when you reacted (17.5% and 30% in dark mode), with a 1.5pt edge when you reacted. The edge is the web's mix of the emoji's reacted edge colour into the page, but takes the highest-contrast stop of the map (the darkest in light, the lightest in dark) instead of the first, and a stronger 85% mix in light, so a pale first stop (fire, sparkles) never washes out on its own yellow tint.
- **Unread:** a 20pt tint capsule with a semibold number (99+ at most), or a tint dot; unread row titles go semibold.
- **Settings badges:** `rounded-md bg-secondary` with a semibold `text-xs` count.
- **Filter chips:** `Chip` (`components/native/Chip.tsx`) copies the web's app-stream chip: 32pt capsule, 1pt border, 13pt label; selected is `bg-muted` with a `border-foreground/20` edge and a foreground medium label, unselected is `border-border` with a muted label. Never a violet fill. Mutually exclusive views use the native `SegmentedControl`.

### Identity
- **People:** `AvatarWrapper` is a circle, 40pt by default. Photo first, then the facehash: a deterministic face on one of the five identity hues, black features, a soft white radial highlight, a slight perspective tilt and monospace initials.
- **Agents:** a round Blobatar on the identity palette. The conversation header's Blobatar animates while a reply generates, and Reduce Motion keeps it still.
- **Workspaces:** `OrgLogo` is a rounded square at 28pt, 40pt or 80pt; without an image it shows white initials on the workspace's identity hue.
- **Circles:** the emoji alone.

### Panels and banners (earlier layouts)
- **Inline panels:** a `muted` block at 20pt radius with 16pt padding for content inside a result or agent chat (the search answer, agent tool approvals, provider notices, the catch-up strip).
- **Home banners:** the same treatment at 22pt radius for account warnings, Slack import progress and the setup checklist.

### Circle hero (earlier layout)
The circle screen opens with its banner running under the status bar (140pt below it), a dark scrim at the top for the glass header, and a fade into the background. The bare emoji overlaps the banner's foot by 26pt, then the name, the description, a members facepile with the count, and the calls pill. Below it, a native segmented control switches Conversations and Apps.

### Sheets and modals
- **Header (iOS 26):** every sheet and modal has a centred title (wrapping to two lines, never truncating), a Liquid Glass close button with `x` on the leading side and a prominent glass confirm with `check` on the trailing side (violet tint, white glyph). A confirm that only closes the sheet (Done) is the plain glass check (`variant: "plain"`). A confirm stays disabled until the form is dirty and valid, and a disabled confirm is always the plain glass check with a tertiary glyph, never a faded violet fill, so it reads as disabled in both themes. Action labels are accessibility labels only.
- **Native modals:** the composer, call scheduling, invites and renaming present as native iOS modals with native headers; their actions come from `SheetToolbar` (`components/native/SheetToolbar.tsx`), the same x and check glass items. The live call is a full-screen cover.
- **Surface:** every sheet, modal and popover paints `bg-elevated` (zinc 900 in dark, one step above the page), never `bg-background`; rows inside stay transparent. Grab handles stay visible in both themes.
- **Native sheets:** inline sheets use `NativeSheet`: an RN `Modal` page sheet whose header (`SheetHeader`) draws the glass actions with `expo-glass-effect`. It deliberately holds no react-native-screens `ScreenStack`, so ordinary RN `Pressable`s work inside. A `search` prop adds a rounded search field under the header.
- **Bodies:** labels above fields, helper and error under their field, one muted intro line at most, no card inside a card, no title or divider block repeating the header.
- **Bottom sheets:** quick pickers without a header (emoji, reactions, photos) use bottom sheets with a 16pt top radius. The emoji picker is a SwiftUI sheet with a medium and a 90% detent that paints its own `GlassSurface` over a transparent presentation background, because iOS 26 turns a system sheet opaque at its tallest detent and the picker must stay Liquid Glass while searching. It draws its own grabber (the system one goes near-black in dark), its glass runs behind the home indicator, and the floating category bar sits above the bottom safe area (or above the keyboard). When it picks a reaction for a text selection it shows the quoted text as one muted line at the top. Callers that accept custom emoji (reactions, statuses, bookmarks, composers) opt in with `customEmoji`; the picker then adds the web's custom sections after Recent (the current circle, the workspace with its logo, then other circles by name, each ending in a dashed "+" cell) behind one `sticker` tab, and search lists custom matches first.
- **Media gallery:** images from messages, attachments and Markdown open in one full-screen gallery (`MediaGallery`, `components/media/LightboxContent.tsx`) over `background`, which turns black when the chrome hides. Its chrome is Liquid Glass with the light-mode edge: a glass `x` close on the top leading side, a glass capsule with `share` and an `ellipsis` menu (Save image, Copy share link) on the top trailing side, and a `1 / 3` glass capsule at the bottom when there is more than one image. One tap slides the chrome off-screen (transform only, never opacity on the glass) and hides the status bar; pulling the image down moves the chrome away with the finger and dismisses past 120pt. The Modal opens without the system fade, which would run an alpha animation over the glass.
- **Identity card sheets:** tapping a person or a circle opens its card in a fit-height `GlassSheet` with `underGrabber`, so the banner runs flush to the sheet's top edge with the grabber over it (Discord style, Bruno 2026-10-13). No framed card sits inside the sheet. Without a banner the header keeps its height: the profile card shows its neutral tint, the circle card a `bg-muted/60` strip. The sheet presents once the card's data is known (at most 150ms after the tap; the card prefetches on press-in) and never shows a skeleton; if the cap passes first, the card fades in when it lands.
- **Fit sheets:** a fit-height `GlassSheet` remembers its measured height per `testID` for the session, so every open after the first presents at its height on frame one instead of starting at medium and retargeting. Give every fit sheet a `testID`. The very first open still measures after presenting, because `BottomSheet` mounts its content only once presented.

### App blocks
- **Source:** every Block UI node copies its web component in `packages/tiptap-svelte/src/svelte/nodes/blockUi/`; block "primary" is the near-black `primary`, never violet.
- **Before the row syncs:** the bordered `rounded-xl` frame with the block's title and its summary when the two differ, and no skeleton. A load or render failure adds one muted 12pt line with a 14pt `CircleAlert`.
- **Closed blocks:** a lock line 6pt under the frame on the 16pt gutter: a 14pt `Lock` and "Closed" in 12.5pt muted text, then "· Reopen" as a medium `text-foreground/80` text button with a 36pt hit height, only for someone who may reopen it. Mirrors never show it.
- **Feed previews:** blocks render as they do in the post but inert, under the preview's fade.
- **App mentions:** the mention chip with the app's 14pt rounded-square `AppMark` (the `Blocks` glyph on `bg-muted` without an icon) and the stored label; it does not navigate anywhere.

### Empty, error and offline states
- **Empty:** `EmptyState` is quiet and never bold: a centred stack with 64pt of vertical padding (24pt when compact), a 24pt tertiary lucide icon at 1.75 stroke (20pt compact), the message in regular 15pt muted text, an optional 13pt muted detail, and an optional small outline button, as on the web. Use it only for a whole screen or main feed that would otherwise be blank. Where an empty list is self-evident (settings lists, emoji, members, integrations, bookmarks) show nothing, or one muted line with no icon and no detail.
- **Errors:** the same stack with a "Try again" action. **Offline:** a quiet state with the reason in muted text; a slim offline banner when cached content is still showing, laid over the content under the header with a 160ms fade so the list never moves. Never grow it inside a list header.
- **Loading:** nothing renders for a surface that might be empty. A skeleton appears only where content is known to exist (the post block, replies on a conversation with a reply count, the messages of an existing DM), shaped like what it replaces.

### Feedback and motion
- **Haptics:** selection for toggles, chips and checks; light impact for taps; medium impact when a menu opens; success, warning and error notifications for outcomes. Toasts fire their own haptic.
- **Motion:** system push and sheet transitions; new content fades in at mount; nothing animates opacity on a glass parent; Reduce Motion stops Blobatar animation.
- **Lists:** rows that are added, removed or reordered after a list has painted move through `animateListChange` (rows slide, new and removed rows fade; only the fade under Reduce Motion). A list held for its first paint (Home) waits for every input that ranks its rows, then fades in once; it never paints and then reorders.
- **Optimistic writes:** sends, edits, reactions and toggles apply at once with no pending label or spinner; only failure speaks, through an error toast.

## Do's and Don'ts

### Do:
- **Do** open the matching web component before building or changing a surface, and carry over its structure, Tailwind sizes, radii, borders, icons and copy keys.
- **Do** take all chrome from the platform: `useNativeHeaderOptions`, `Stack.Screen` titles, `Stack.Toolbar` buttons and menus, `Stack.SearchBar`, zeego UIMenus and `NativeSheet`. The tab bar is the one piece of chrome the app draws itself, from `GlassSurface`.
- **Do** use lucide everywhere: `Icon` in content, `NATIVE_ICONS` in chrome with template rendering (`iconRenderingMode="template"`, `renderingMode="template"`, `renderingMode: "alwaysTemplate"`).
- **Do** render every string in Geist through `font-sans`, at weights 400 to 700, and use the web's text sizes on rebuilt surfaces.
- **Do** use the web's token classes, and reserve Reintersect Violet for the single primary action, the caret, send and unread markers (The One Primary Rule).
- **Do** keep settings as outlined `rounded-xl border` cards with full-width dividers, an in-content heading, and uppercase group labels on the index only.
- **Do** hide an option the current agent, plan or platform does not support.

- **Do** check every screen in both themes: menu icons white in dark and red when destructive, nothing collapsed, nothing invisible.
- **Do** use the real brand marks (`BrandLogo`, `ToolkitLogo`), never stand-ins.
- **Do** run `/impeccable polish` on any surface that reads as rough before handing it over.

### Don't:
- **Don't** reproduce the PWA's top bar, draw a header, back button or title bar inside a screen, or use `Stack.Title`.
- **Don't** use SF Symbols, `expo-symbols` or any non-lucide icon set, and never put a lucide PNG in native chrome without template rendering (it draws black and ignores the tint).
- **Don't** mix iOS ladder classes and web sizes within one rebuilt surface, and don't push a rebuilt surface back toward iOS Settings (coloured tiles, a grouped canvas, inset hairlines).
- **Don't** tint decorative glyphs, status tiles or quote rules violet, and never use a `brand-*` class unless the matching web element uses it.
- **Don't** box a circle emoji, round a workspace logo or square a person.
- **Don't** show a skeleton for a list that might be empty, a "Saving…" label or spinner for an optimistic write, or a disabled control for an unsupported option.
- **Don't** add shadows to resting surfaces (the light-mode `GlassSurface` edge is the only one), hand-roll glass where a native bar or `GlassView` exists, or animate opacity on a glass parent.
- **Don't** paint a sheet, modal or popover `bg-background`, or draw an icon on a coloured fill (swipe action, badge, remove X) in anything but white, in both themes.
- **Don't** put purple on anything but the single primary action (and the caret, send and unread markers), bold an empty state, add an empty state where emptiness is obvious, or leave a subtitle under one.
- **Don't** set a line height on a `TextInput`, let a multi-line box collapse, or put a field box inside a card (settings cards that mirror the web's are the exception).
- **Don't** draw a blur, gradient or scrim under a bar, or hide a native scroll edge to draw a custom one.
- **Don't** use hairline separators where a divider has to be seen; use 1pt `border` lines.
