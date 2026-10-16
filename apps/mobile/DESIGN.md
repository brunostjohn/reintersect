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
    fontFamily: "Geist"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: "32px"
    letterSpacing: "-0.6px"
  section-title:
    fontFamily: "Geist"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: "28px"
  settings-title:
    fontFamily: "Geist"
    fontSize: "18px"
    fontWeight: 500
    lineHeight: "28px"
  body:
    fontFamily: "Geist"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "24px"
  label:
    fontFamily: "Geist"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: "20px"
  meta:
    fontFamily: "Geist"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "20px"
  description:
    fontFamily: "Geist"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "18px"
  section-label:
    fontFamily: "Geist"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: "16px"
    letterSpacing: "0.3px"
  caption:
    fontFamily: "Geist"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: "16px"
  mono:
    fontFamily: "Menlo"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "20px"
  ladder-largetitle:
    fontFamily: "Geist"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: "41px"
  ladder-title1:
    fontFamily: "Geist"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: "34px"
  ladder-title2:
    fontFamily: "Geist"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: "28px"
  ladder-title3:
    fontFamily: "Geist"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: "25px"
  ladder-headline:
    fontFamily: "Geist"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: "22px"
  ladder-body:
    fontFamily: "Geist"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: "22px"
  ladder-subhead:
    fontFamily: "Geist"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: "20px"
  ladder-footnote:
    fontFamily: "Geist"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "18px"
  ladder-caption1:
    fontFamily: "Geist"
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

The phone app is the web app at phone width, wearing native iOS chrome. Everything below the navigation bar should look like `apps/dashboard` does on a phone: the same structure and hierarchy, the same components, the same lucide icons, the same copy keys, Geist type and the web's zinc neutrals. Divergence from the web is the bug. When a surface is rebuilt, its reference is the matching web component in `apps/dashboard/src/lib/components/**`, and that component's Tailwind sizes, radii, borders and icons carry over class for class wherever NativeWind supports them.

The frame around the content stays native and Liquid Glass: native stack headers with the glass back button and `Stack.Toolbar` items and menus, `NativeTabs` with the detached search circle, UIMenus through zeego, native sheets, and a strong progressive blur under every transparent header. The PWA's own top bar (sidebar toggle, search, compose row) is never reproduced; the native header and its toolbar replace it. This direction replaced the earlier fully native design (SF Pro, SF Symbols, iOS semantic colours, inset-grouped settings) on 2026-10-03.

**Rebuild status.** The post view (`app/(app)/conversation/[id].tsx` and `components/posts/**`) and settings (workspace and circle settings, through `SettingsScaffold` and `components/settings/**`) are rebuilt to web parity. Home, the circle feed and hero, Inbox, Agents, DMs, Search, the new-conversation composer, calls and onboarding still use the earlier native-styled layouts (edge-to-edge rows, the iOS text-style ladder, native large titles), with lucide icons, Geist and the zinc tokens already applied. Those screens move to web parity one surface at a time; until a screen is rebuilt, edit it in its current idiom rather than mixing the two within one screen.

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
- **Reintersect Violet** (`brand`, `theme.brand`, `bg-brand-500/600`, `text-brand-600 dark:text-brand-400`): the accent (#773aed light, #9068f7 dark). It marks only: the one primary action on a screen or sheet, the prominent glass confirm in a sheet header, the composer send button, the native selected tab, switch on-tracks, the text caret and selection, and highlights (`bg-brand-500/[0.08]` for the reply thread you are answering, `bg-brand-500/15` for a text-reaction highlight). Text buttons, row actions, links in settings, counts and selected chips are neutral. `BRAND` and `BRAND_DARK` in `packages/ui-react-native/lib/themeTokens.ts` are the literal spellings for native APIs that need a colour value. Reaction chips never take the tint: their colour comes from the emoji itself.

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
**The One Primary Rule.** Reintersect Violet appears once per screen or sheet for the single primary action (the sheet's prominent confirm, the composer send, the one filled primary button), plus the native selected tab, switch on-tracks, the caret and selection, and thread and text highlights. `primary` is near-black and is never an accent. Everything else follows the web's neutrals: "Skip for now", "Browse all connectors" and "Add members" are foreground text (`Button variant="ghost"` or a neutral row), tertiary actions are muted, "3 replies" style counts are muted, selected chips and segments use the web's `bg-muted` + `border-foreground/20` treatment, and row icons are `tone="label"` or `secondary`. A leading glyph that only labels a row, a status icon, a call tile or a quote rule stays neutral. Bruno flags every extra violet element as a bug.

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
- **Earlier layouts:** feeds and Home are full-bleed rows on the 16pt gutter with no separators, compact rows at least 44pt and regular rows 52pt, with the unread dot in the left gutter. Home stays hidden until the above-the-fold queries settle. Feeds end with the bottom safe area plus room for the tab bar and its accessory.
- **Composers:** the reply composer floats at the bottom over a progressive blur, tracking the keyboard frame. While the editor is focused, a full-width formatting bar rides on top of the keyboard. The new-conversation composer is a native modal.
- **Devices:** iPhone is the acceptance target; the same components, lucide components and PNG icon set keep layouts compatible with Android.

### Named Rules
**The No Top Bar Rule.** Nothing under the native header recreates the PWA's top bar or a header of its own. A rebuilt screen's identity is its in-content heading, and the native title appears only once that heading scrolls under the bar.

## Elevation & Depth

Depth comes from borders and material, not shadows. Rebuilt surfaces are flat and outlined as on the web: settings cards, the decision card, reply cards and inputs are defined by a 1px `border-border` stroke on the background, and pressed rows take the muted fill. The only floating layer is Liquid Glass, and it comes from the system: navigation bars, the tab bar and its bottom accessory, toolbar items, menus, search bars, and `GlassSurface` (an `expo-glass-effect` regular `GlassView`) for the reply composer pill, the formatting bar, the next-thread button and agent prompts. Where Liquid Glass is unavailable, `GlassSurface` falls back to a 40-intensity system blur with a hairline edge, then to `card` at 85%. In light mode `GlassSurface` also draws a 0.5pt ring and a soft 16pt shadow, the one shadow in the app, because pale glass on a white page otherwise has no edge; dark mode has neither. Presented surfaces (sheets, popovers, lifted context-menu rows) sit on `elevated`, one step above the page in dark.

Scrims exist only where content meets chrome: the circle banner carries a dark gradient under the status bar and fades into the background at its foot, composers sit on a stacked progressive blur, and every transparent native header sits on a heavy progressive blur (three masked BlurViews at 100, 70 and 40 plus a background scrim, never a hard edge). At rest it covers the status bar and the bar and fades out 16pt below it, so headings at rest are never blurred; once content scrolls under the bar a 72pt deeper band slides in, so text under the title is unreadable. A programmatic scroll (jump to a reply, an anchored thread, a scroll target) lands its target `HEADER_BLUR_CLEARANCE` (80pt) below the bar edge, clear of the band. Stack layouts mount it through `headerBlurLayout`; screens feed it with `useHeaderBlurOnScroll()` or keep the deep band on with `useHeaderBlurExtended()` (threads, inverted lists). The circle screens mount their own, hidden while the banner is on screen.

### Named Rules
**The System Glass Rule.** Glass is never hand-rolled with blur and borders when a native bar, toolbar or `GlassView` can supply it, and a Reanimated opacity animation never wraps a glass view (it breaks the material in every descendant).

**The Flat Rest Rule.** No shadows on resting surfaces.

**The Blur Rule.** Every header that floats over content has the progressive blur, intense enough that text under the title cannot be read, and nothing readable sits under the fade at rest. Never a plain `BlurView` with a hard edge.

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
- **In native chrome:** `Stack.Toolbar` items, `NativeTabs`, zeego menus and `NativeSheet` actions need images, so they use `NATIVE_ICONS` from `lib/nativeIcons.generated.ts`, keyed by lucide kebab-case name (`NativeIconName`). The PNGs are black and must render as templates to take the tint (see "Icons" under Native constraints in `docs/apps/mobile.mdx`).
- **Choice:** the same lucide icon the web uses for the same action. SF Symbols are not used anywhere.

### Navigation chrome
- **Stack headers:** every stack uses `useNativeHeaderOptions`: transparent headers, no shadow lines, the minimal Liquid Glass back button, titles in the foreground colour and every header item in the tint. Titles are set through `Stack.Screen` options; `Stack.Title` is never used because it drops the title colour.
- **Titles:** rebuilt screens show an in-content heading and keep the native title empty until it scrolls away (`SettingsScaffold` does this; the post view keeps it empty). Inbox, Agents, Search, Drafts and the workspace picker still use native large titles. Home has no title: the toolbar workspace switcher is its identity.
- **Toolbars:** header actions are `Stack.Toolbar` buttons and menus with lucide images (`settings`, `square-pen`, `ellipsis`, `bell`), always with `iconRenderingMode="template"`. Grouped options are `Stack.Toolbar.Menu` sections with checkmarks and destructive items at the end. The composer's post action is a prominent `send` button.
- **Home toolbar:** the left item is the workspace switcher: a 28pt rounded-square logo, the workspace name in semibold, and a 14pt `ChevronsUpDown`, opening a UIMenu with `check` on the active workspace. The right items are Settings and New conversation.
- **Tab bar:** `NativeTabs` with Home (`house`), Inbox (`inbox`, with the unread badge capped at 99+) and Agents (`bot`, labelled with the workspace's agent noun), plus Search (`search`) as a `role="search"` tab that iOS 26 renders as the detached Liquid Glass circle and iOS 27 promotes. On a circle, the tab bar's bottom accessory holds "Start a conversation in {circle}".

### Post view (rebuilt, signature)
The native header carries the circle's emoji and name as its title, with the `bell`/`bell-off` subscription toggle and the `ellipsis` post menu as Liquid Glass `Stack.Toolbar` items (Bruno moved these back to the chrome and dropped the web's breadcrumb, 2026-10-03). Below it, top to bottom, as on the web: the author row (avatar, name in medium `text-sm` with role chip, role line in `text-xs`, relative time); the title as a page title; the decision card (`rounded-xl border bg-card`, with a faint violet edge while a decision run is in progress and the selection wash when a link targets it); the body; agent runs and resources; the Calls block; the action row (`SmilePlus`, `Gavel`, `Bot`, `Phone` in 40pt round hit areas); a 1px divider; then the Activity header with its facepile and count. Below it, timeline lines (13pt muted text on a 1px connector) interleave with reply cards: `rounded-3xl` bordered cards on `bg-muted/50`, joined into one column per thread, with replies in `text-base`. The composer at the bottom is a Liquid Glass pill with a `Paperclip` attach menu on the left and a 32pt violet `ArrowUp` send button that appears once the draft has content; above it sit the typing indicator and, when replies exist, the 40pt glass next-thread button (`ChevronDown`). The focused editor brings the full-width glass formatting bar. The PWA's top bar is not reproduced: the post view's header carries only the glass back button.

### Settings (rebuilt)
- **Scaffold:** `SettingsScaffold` renders the in-content heading and sets the native title only after the heading scrolls under the bar. The settings index uses the page-title heading; other pages use the settings title with a muted description and a divider below, or (with `divider={false}`) a semibold `text-xl` title with a 13pt description and no divider. Circle settings pass their own `heading`.
- **Group labels:** uppercase `text-xs` semibold muted labels (`SettingsGroupLabel`) appear on the settings index only. Other pages head their groups with a medium 15pt label (`SettingsSectionLabel`, `InsetGroup` header).
- **Cards:** `SettingsCard` and `InsetGroup` are outlined `rounded-xl border` cards 16pt from the edges, on the screen background, with full-width 1px row dividers and muted `text-sm` footers.
- **Rows:** `SettingsRow` (16pt lucide icon or emoji, medium `text-sm` label, optional 13pt description, detail, lock, count badge, 16pt `ChevronRight`); `SettingsItem` for `ListRow`-shaped rows inside cards; `SettingsValueRow` (a `rounded-md bg-secondary` picker with a `ChevronDown` that opens a UIMenu); `SettingsActionRow` (tint or destructive label); `GroupedSwitchRow` (native `Switch` on a tint track); `GroupedCheckRow` (single choice with a `Check` and a selection haptic).
- **Fields:** `SettingsField` stacks a medium `text-sm` label, a bordered `Input`, then muted helper text or a destructive error.
- **Buttons:** `SettingsButton` uses the web's button shape: `rounded-md`, 40pt (32pt small), in default (violet), outline, secondary and destructive variants.

### Lists (earlier layouts)
- **Section header (`ListSection`):** a 44pt row with the title in bold Title 3 on the 16pt gutter, 20pt above. Collapsible sections add a tinted disclosure chevron and a selection haptic.
- **Row (`ListRow`):** separators are 1pt `border` lines (hairlines read as invisible), only in grouped lists, never in plain feeds. Transparent at rest, `accent` while pressed, with a leading column (avatar, icon or bare emoji), a ladder-body title (semibold when unread), an optional subhead subtitle, trailing content and an optional tertiary `ChevronRight`.
- **Feed rows:** conversation previews, notification rows, agent conversations and messages are full-bleed rows with an avatar column, a meta line, a two-line title, then meta and reactions. Long press opens a native context menu.
- **Context menus:** `NativeContextMenu` wraps a row in a zeego UIMenu with lucide template images and a haptic on open. The lifted row sits on a 16pt rounded `elevated` card (white in light, zinc 900 in dark), so the row it wraps must not paint its own `bg-background`. Menu icons follow the label colour (white in dark) and destructive icons are red, because both components pass an explicit tint (`menuIconStyle`). `NativeDropdown` opens on a single tap of any trigger, including a plain `View`. Inbox rows swipe from the leading edge to toggle read and from the trailing edge to archive.

### Buttons
- **Shared `Button`:** capsules on native (`rounded-full`), pressed at 70% opacity, disabled at 40% (a disabled control keeps its variant and only fades, never turns into a grey fill). `default` is the web's near-black `primary` fill; `brand` is the violet fill with a white semibold label, for the single primary action, at 50pt (36pt small, 54pt large, 44pt icon). `outline` is bordered on the background with a foreground label (the web outline), `secondary` is the muted fill with a foreground label, `ghost` and `link` are a foreground label alone, `destructive` is the red fill. Text actions ("Skip for now") are `ghost`; a tertiary text action puts `text-muted-foreground` on its label.
- **Rebuilt surfaces** use the web's `rounded-md` shape (`SettingsButton` in settings).
- **Header actions** are toolbar buttons, not in-content buttons.

### Inputs / Fields
- **Text input:** the shared `Input` is bordered as on the web: 44pt, 1px `border-input`, transparent fill, `rounded-md`, 12pt horizontal padding, 16pt Geist with no line height and a muted placeholder, optically centred (The Field Text Rule); read-only at 50% opacity. No focus ring: the cursor is violet and is the focus signal.
- **Multi-line:** `Textarea` and `TextField multiline` keep a 96pt minimum height through an inline style as well as the class, so a box never collapses to a line in either theme; text starts top-left with 12pt padding.
- **Form fields:** `FormField` (`components/native/FormField.tsx`) puts a medium 15pt label 8pt above the control and a 13pt muted helper or destructive error 8pt below it; the error belongs under its own field. `TextField` (`components/native/TextField.tsx`) is the bordered box with `prefix`, `leading`, `trailing` and `invalid`. Forms never put a field box inside another bordered card.
- **Search:** prefer `Stack.SearchBar` wherever the screen has a native header.

### Chips and badges
- **Reaction chips:** capsules with the emoji and a semibold tabular count, washed in the emoji's own gradient from the shared emoji colour maps (`@reintersect/effect/emojiColours/maps`; custom emoji carry their own map) at 20% at rest and 30% when you reacted (17.5% and 30% in dark mode), with a 1.5pt edge when you reacted. The edge is the web's mix of the emoji's reacted edge colour into the page, but takes the highest-contrast stop of the map (the darkest in light, the lightest in dark) instead of the first, and a stronger 85% mix in light, so a pale first stop (fire, sparkles) never washes out on its own yellow tint.
- **Unread:** a 20pt tint capsule with a semibold number (99+ at most), or a tint dot; unread row titles go semibold.
- **Settings badges:** `rounded-md bg-secondary` with a semibold `text-xs` count.
- **Filter chips:** `Chip` (`components/native/Chip.tsx`) copies the web's app-stream chip: 32pt capsule, 1pt border, 13pt label; selected is `bg-muted` with a `border-foreground/20` edge and a foreground medium label, unselected is `border-border` with a muted label. Never a violet fill. Mutually exclusive views use the native `SegmentedControl`.

### Identity
- **People:** `AvatarWrapper` is a circle, 40pt by default. Photo first, then the facehash: a deterministic face on one of the five identity hues, black features, a soft white radial highlight, a slight perspective tilt and monospace initials.
- **Agents:** a round Blobatar on the identity palette. Lists render still blobs; only the conversation header animates while a reply generates, and Reduce Motion keeps it still.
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
- **Bottom sheets:** quick pickers without a header (emoji, reactions, photos) use bottom sheets with a 16pt top radius. The emoji picker is a SwiftUI sheet with a medium and a 90% detent that paints its own `GlassSurface` over a transparent presentation background, because iOS 26 turns a system sheet opaque at its tallest detent and the picker must stay Liquid Glass while searching. It draws its own grabber (the system one goes near-black in dark), its glass runs behind the home indicator, and the floating category bar sits above the bottom safe area (or above the keyboard). When it picks a reaction for a text selection it shows the quoted text as one muted line at the top.

### App blocks
- **Source:** every Block UI node copies its web component in `packages/tiptap-svelte/src/svelte/nodes/blockUi/`; block "primary" is the near-black `primary`, never violet.
- **Before the row syncs:** the bordered `rounded-xl` frame with the block's title and its summary when the two differ, and no skeleton. A load or render failure adds one muted 12pt line with a 14pt `CircleAlert`.
- **Closed blocks:** a lock line 6pt under the frame on the 16pt gutter: a 14pt `Lock` and "Closed" in 12.5pt muted text, then "· Reopen" as a medium `text-foreground/80` text button with a 36pt hit height, only for someone who may reopen it. Mirrors never show it.
- **Feed previews:** blocks render as they do in the post but inert, under the preview's fade.
- **App mentions:** the mention chip with the app's 14pt rounded-square `AppMark` (the `Blocks` glyph on `bg-muted` without an icon) and the stored label; it does not navigate anywhere.

### Empty, error and offline states
- **Empty:** `EmptyState` is quiet and never bold: a centred stack with 64pt of vertical padding (24pt when compact), a 24pt tertiary lucide icon at 1.75 stroke (20pt compact), the message in regular 15pt muted text, an optional 13pt muted detail, and an optional small outline button, as on the web. Use it only for a whole screen or main feed that would otherwise be blank. Where an empty list is self-evident (settings lists, emoji, members, integrations, bookmarks) show nothing, or one muted line with no icon and no detail.
- **Errors:** the same stack with a "Try again" action. **Offline:** a quiet state with the reason in muted text; a slim offline banner when cached content is still showing.
- **Loading:** nothing renders for a surface that might be empty. A skeleton appears only where content is known to exist (the post block, replies on a conversation with a reply count, the messages of an existing DM), shaped like what it replaces.

### Feedback and motion
- **Haptics:** selection for toggles, chips and checks; light impact for taps; medium impact when a menu opens; success, warning and error notifications for outcomes. Toasts fire their own haptic.
- **Motion:** system push and sheet transitions; new content fades in at mount; nothing animates opacity on a glass parent; Reduce Motion stops Blobatar animation.
- **Optimistic writes:** sends, edits, reactions and toggles apply at once with no pending label or spinner; only failure speaks, through an error toast.

## Do's and Don'ts

### Do:
- **Do** open the matching web component before building or changing a surface, and carry over its structure, Tailwind sizes, radii, borders, icons and copy keys.
- **Do** take all chrome from the platform: `useNativeHeaderOptions`, `Stack.Screen` titles, `Stack.Toolbar` buttons and menus, `Stack.SearchBar`, `NativeTabs`, zeego UIMenus and `NativeSheet`.
- **Do** use lucide everywhere: `Icon` in content, `NATIVE_ICONS` in chrome with template rendering (`iconRenderingMode="template"`, `renderingMode="template"`, `renderingMode: "alwaysTemplate"`).
- **Do** render every string in Geist through `font-sans`, at weights 400 to 700, and use the web's text sizes on rebuilt surfaces.
- **Do** use the web's token classes, and reserve Reintersect Violet for the single primary action, the caret, send, the selected tab and unread markers (The One Primary Rule).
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
- **Don't** put purple on anything but the single primary action (and the caret, send, selected tab and unread markers), bold an empty state, add an empty state where emptiness is obvious, or leave a subtitle under one.
- **Don't** set a line height on a `TextInput`, let a multi-line box collapse, or put a field box inside a card.
- **Don't** leave a header without its progressive blur, or let the blur sit over readable content at rest.
- **Don't** use hairline separators where a divider has to be seen; use 1pt `border` lines.
