---
name: Reintersect Landing
description: The selected Type homepage opening, where a source-faithful product story carries a conversation into a Decision and connected work.
colors:
  page: "#080809"
  foreground: "#eeedef"
  soft-foreground: "#a9a6b0"
  product-background: "hsl(240 10% 3.9%)"
  product-foreground: "hsl(0 0% 98%)"
  product-sidebar: "hsl(240 5.9% 10%)"
  product-surface: "hsl(240 3.7% 15.9%)"
  product-muted: "hsl(240 5% 64.9%)"
  product-border: "hsl(240 3.7% 15.9%)"
  accent-violet: "#773aed"
  citation-violet: "#9068f7"
  focus-violet: "#b99cf9"
  canvas-foreground: "#fafafa"
  canvas-border: "#303036"
typography:
  display:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(80px, 7.65vw, 116px)"
    fontWeight: 540
    lineHeight: 0.99
    letterSpacing: "-0.04em"
  body:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "-0.2px"
  product-body:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.65
    letterSpacing: "normal"
  product-title:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 600
    lineHeight: "36px"
    letterSpacing: "-0.025em"
  label:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.33
    letterSpacing: "normal"
  control:
    fontFamily: "Geist Variable, sans-serif"
    fontSize: "14px"
    lineHeight: "20px"
rounded:
  control: "6px"
  field: "8px"
  canvas: "12px"
  pill: "999px"
spacing:
  unit: "8px"
  desktop-gutter: "48px"
  mobile-gutter: "24px"
  product-sidebar: "288px"
  product-width: "1280px"
  product-height: "intrinsic desktop hero; bounded mobile teaser; viewport-aware chapters"
components:
  waitlist-button:
    backgroundColor: "{colors.accent-violet}"
    textColor: "#ffffff"
    typography: "{typography.control}"
    rounded: "{rounded.field}"
    padding: "0 20px"
    height: "48px"
  waitlist-input:
    backgroundColor: "rgb(255 255 255 / 0.06)"
    textColor: "#ffffff"
    typography: "{typography.control}"
    rounded: "{rounded.field}"
    padding: "0 16px"
    height: "48px"
  product-canvas:
    backgroundColor: "{colors.product-background}"
    textColor: "{colors.canvas-foreground}"
    rounded: "{rounded.canvas}"
    size: "responsive intrinsic hero; camera-framed chapter canvas"
  decision-card:
    backgroundColor: "{colors.product-background}"
    textColor: "{colors.product-foreground}"
    rounded: "{rounded.canvas}"
    padding: "20px 24px 0"
---

# Design System: Reintersect Landing

## Overview

**Creative North Star: "The Product in the Dark"**

The root homepage makes the working product the visual object. A dark neutral stage leaves room for
the dashboard to carry the spectacle, while off-white Geist and a restrained violet signal keep the
invitation legible. The selected Type opening places the product beneath the headline and waitlist,
then carries one conversation through Decision, execution, and source return.

The outer camera owns framing, scale, and motion. The product canvas follows the actual
`apps/dashboard` components, including their dark tokens, 18rem sidebar, controls, citations,
and run states. Four chapters play local demonstrations as they become visible on desktop
and mobile. Reduced motion shows their static final frames with the same explanatory copy.

**Key Characteristics:**

- Dark neutral canvas with off-white foreground and selective violet action.
- A static responsive hero preview and four independent product frames.
- Product geometry and interaction structure remain inside the camera boundary.
- Each chapter derives its fixture state from local elapsed time and retains that time while paused.
- The decorative stage is inert; navigation and the existing waitlist remain available outside it.
- Ordered-dithered violet light rises from the top edge of the hero preview and each chapter frame, feathered around every text block, each chapter on its own dither screen. There are no soft blooms, and light never sits beneath text.

## Colors

The palette is nearly black and quietly layered; violet appears where an action, citation, focus
state, or camera edge needs attention.

### Primary

- **Signal Violet** (`{colors.accent-violet}`): Waitlist submission and the primary interactive signal.
- **Citation Violet** (`{colors.citation-violet}`): Source links and citation navigation inside the product replica.

### Neutral

- **Night Field** (`{colors.page}`): The root homepage and outer story ground.
- **Off-White** (`{colors.foreground}`): Outer headings, navigation emphasis, and readable page text.
- **Product Night** (`{colors.product-background}`): The replica's dashboard ground.
- **Product Surface** (`{colors.product-surface}`): Dashboard controls, muted rows, reply wells, and cards.
- **Product Muted** (`{colors.product-muted}`): Secondary dashboard copy and utility labels.
- **Canvas Border** (`{colors.canvas-border}`): The 1px edge around the framed product canvas.

### Named Rules

**The Violet Signal Rule.** Keep violet selective: it marks the primary action, citations, focus,
and the dithered light spill above each product frame. The closing mark carries a local violet rim within its graphite material. Product surfaces remain dark neutrals.

**The Product Boundary Rule.** The outer presentation may transform and crop the camera; do not
restyle the dashboard internals to compensate for a framing change.

## Typography

**Display Font:** Geist Variable (with `ui-sans-serif`, `system-ui`, `sans-serif` fallbacks)

**Body Font:** Geist Variable (with `ui-sans-serif`, `system-ui`, `sans-serif` fallbacks)

**Character:** A single variable sans keeps the marketing layer and source-shaped interface in the
same voice. Large headings are dense and slightly tightened; product copy keeps the 16px/1.65 body
measure that makes the conversation readable.

### Hierarchy

- **Display** (540, `clamp(80px, 7.65vw, 116px)`, 0.99): The selected Type opening headline.
- **Body** (400, 17px, 1.6, `-0.2px`): Outer introductory copy. The closing invitation uses 18px body copy, reducing to 16px below 600px.
- **Closing headline** (500, `-0.04em`): Two intentional lines, “Bring something” and “you’re building.” Desktop uses `clamp(72px, 6.8cqw, 112px)` with 0.98 line height; at 1100px and below it uses `clamp(64px, 8.8cqw, 88px)`, and below 600px `clamp(38px, 11cqw, 58px)` with 1.02 line height.
- **Product title** (600, 30px, 36px, `-0.025em`): Conversation title inside the dashboard canvas.
- **Product body** (400, 16px, 1.65): Conversation, reply, and agent text.
- **Label** (500, 12px, 1.33): Workspace notes and compact product metadata.

### Named Rules

**The One Voice Rule.** Use Geist Variable throughout the homepage. Let hierarchy come from size,
weight, line height, and controlled tracking rather than a second display face.

## Layout

The Type opening pairs the locked headline and paragraph with the shared waitlist. Public navigation presents the early-access action. A separate static hero preview sits beneath them. Discuss, Decide, Remember, and Build together follow as four ordinary page sections, each with its existing title, introduction, main product demonstration, and compact illustrated feature bento. The supplied testimonial appears after Decide. The nine-card “The rest of Reintersect.” showcase follows the chapters and precedes the closing waitlist and the two-band footer.

`HeroPreview.svelte` renders desktop and compact product layouts during SSR. `hero-preview.css` selects them with container queries, so the first paint does not depend on a JavaScript width measurement. The hero starts at the top of the conversation. Desktop shows the complete published Decision and completed agent card inside its open Agents group; phones use a 400–480px teaser with a bottom fade, keeping the conversation and Decision headings readable, and the frame keeps its 1px edge and 12px corners so the light above it meets a rounded card. Replies are omitted from this static excerpt. Desktop product height follows its content; fully published Decision stacks and their conversation slots use intrinsic height and normal flow, avoiding a zero-height SSR card followed by a hydration shift.

`Homepage.svelte` owns the page and one viewport coordinator. `chapters.ts` owns the four sections' copy. Each `ChapterDemo.svelte` owns elapsed time, completion, reset handling, and lazy playback loading. `chapter-timeline.ts` maps local elapsed time to fixture state and cursor cues. `ProductScene.svelte` frames that chapter's product canvas; `StoryCursor.svelte` measures targets only within that frame. `DitherField.svelte` and `dither/` own the WebGL2 light spill: `Homepage.svelte` places one behind the hero preview stage and `ChapterDemo.svelte` places one behind each demo frame, dim until that chapter's story has started. Chapters carry no hairline separators; spacing and each frame's light mark the section starts.

Native page scrolling is preserved. `chapter-coordinator.ts` and `visibility.ts` select at most one eligible demonstration. At least 50% of the actual frame must remain visible for 200ms before playback starts or resumes; dropping below 50% pauses immediately. Eight continuous seconds at zero visibility marks a restart, applied on return before eligibility. Shorter absences retain elapsed time. Completed demonstrations hold while visible and use the same offscreen reset rule. Hidden documents and open feature panels suspend playback without manufacturing an offscreen absence. Visible captions and playback buttons are removed; each figure retains an assistive description.

`chapter-playback.ts` loads GSAP Core lazily on the client and advances a paused local timeline. It does not capture wheel or touch gestures, tween page scroll, or load scroll plugins. Unmounting removes playback timelines, observers, listeners, and pending work. Reduced motion and playback import failure show static final frames with the same chapter introductions and feature cards. Decorative playback does not add product analytics events.

Feature cards and illustrations render during SSR. Narrow waitlist helpers preserve their reserved wrapped height.

The closing invitation is a spacious finale on the continuous dark page ground. Above 1100px,
a centered container (maximum 1600px, 72px side gutters) pairs the copy and dimensional mark in
7fr/5fr columns with a 24px gap. The artwork occupies 500–620px of height beside the invitation.
At 1100px and below, artwork precedes copy in a single column with 24px gutters and a 280px stage.
Below 600px, the stage is 200px tall and gutters reduce to 16px. The shared form has a desktop
maximum width of 560px and fills the phone column. The two-line heading, real-project paragraph,
and form remain readable without waiting for graphics.

Chapter frames retain the dashboard's 18rem sidebar and native component geometry inside a camera that fits the available space. Wider frames can show the full workspace; narrower frames focus the main pane. The hero uses CSS responsiveness with an intrinsic desktop layout and bounded mobile crop. Chapter cameras transform a fixed native canvas without changing its layout height while zooming; the frame border stays outside that transform. Reading holds start after content and framing settle. Camera and pane travel use 600ms with cubic-bezier(0.77, 0, 0.175, 1); product transitions retain their native 180–504ms timings. Visible targets stay in place: the pane moves only enough to reveal clipped content. Cursor travel takes 700ms and caches its destination before the action mutates the DOM. Click feedback shrinks the cursor to 88% over 180ms. Native shimmers use the same local elapsed time and freeze with playback. The product frame retains a 12px radius. Compact Update sheets align their heading, optional note, helper text, and actions to a shared 16px horizontal inset. A docked update banner offsets the published Decision by its measured layout height minus one overlapping border pixel. The Decision’s top corners flatten with the update presence and return to 12px when the banner leaves.

Mobile keeps all four chapters in document flow in the compact app layout.

The settled reading holds, focus policy, source visits, and native entrance timings are documented
in [DEMO_MOTION.md](./src/lib/components/homepage/DEMO_MOTION.md), together with the completed
desktop and compact playback validation.

## Feature discovery

`features.ts` owns 25 landing-local, typed feature definitions: Discuss 4, Decide 5, Remember 3, Build 4, and Supporting 9. Discuss and Build keep two-by-two desktop grids. Remember keeps its wide lead above two cards. Decide uses one row of five cards at homepage-container widths of at least 1280px and two rows from 1101px to 1279px, with compact horizontal search and history cards on the second row. The supporting showcase mixes wide anchors with smaller cards across a maximum width of 1296px. At 1280px and above, notifications spans two rows beside short search and work-aware-agent cards; cloud computer and SDK use wide horizontal cards alongside smaller team and output cards. From 1101px to 1279px, supporting cards use three columns with double-width anchors. At 1100px and below, every section becomes a native swipeable, snapping card row: one full card below 600px, two from 600px to 849px, and three from 850px to 1100px, retaining a glimpse of the next card when more remain. A named outer homepage container keeps narrow desktop columns in their desktop grid. Desktop side-by-side chapters share a bottom edge between the demo frame and bento. When the demo is taller, the heading group and bento spread to its top and bottom; when it is shorter, the demo aligns to the bottom. No chapter sticks during scroll. Decide places its bento below the demo on desktop, and vertically centers the subtitle against its heading. Stacked chapters at 1100px and below follow heading, demo, then cards in both document and visual order. Each chapter owns one card row; desktop grid placement preserves the side-by-side composition and common bottom edge. Every collapsed card has its approved title, one-sentence summary, static product-specific illustration, and consistent expand affordance. Compact illustrations use distinct, legible compositions. A flush darker illustration stage meets the warmer card body, with internal padding around the artwork. Phone and tablet rails extend to the viewport edges, retaining the page inset for the first card and a glimpse of the next. Every card in a scrolling row shares the same illustration-stage height so the boundary above its title stays aligned: 260px for Decide and Supporting, 184px for the other chapters. Visible rails advance every six seconds through the remaining cards once and stop when the final visible group is reached. Keyboard focus, pointer interaction, hidden documents, open panels, and reduced motion suspend automatic progression. The rows have no visible playback controls. Expanded supporting and new Decision illustrations use intrinsic height; the explanation and artwork share an internal scroll area while the close button remains reachable. Other illustrations retain their 220px area. The page communicates conversation → Decision → execution without opening a card.

`FeaturePanel.svelte` reuses the shared Dialog primitives for naming, focus trapping, scroll locking, outside dismissal, and Escape. One panel opens at a time. Desktop width is capped at 760px; below 768px the same primitive presents a bottom sheet capped at 88dvh with safe-area padding and internal scrolling. Escape, the backdrop, the close control, and the dialog primitive's own open change all route into one close request; the first request wins and later ones are ignored, so a second dismissal during the exit cannot strand the panel. The request always completes: the panel unmounts, focus returns to the source card without scrolling from one restoration point after the focus trap is torn down, the scroll lock is released, and coordinator suspension ends.

`feature-motion.ts` uses WAAPI on the `.feature-panel` element and the backdrop alone; it never hides, clones, or clips the source card. At 768px and wider, pointer activation fades the panel from 0 to 1 and scales it from 0.96 to 1 over 200ms with `cubic-bezier(0.23, 1, 0.32, 1)`. Its transform origin is the source card’s centre clamped into the panel box, and it starts at most 24px along the straight line toward that centre. Closing reverses to scale 0.97 over 150ms. The backdrop fades in over 160ms and out over 140ms. Below 768px the whole panel slides from `translateY(100%)` over 280ms and leaves over 240ms with `cubic-bezier(0.32, 0.72, 0, 1)`, and the card stays visible beneath the backdrop. Keyboard activation changes opacity alone over 120ms in both directions, and reduced motion changes opacity alone, 160ms in and 140ms out. The mode is resolved again at close, so a breakpoint change between opening and closing exits with the current layout’s own motion. Entry animations hold no fill, so a cancelled entry rests at the panel’s stylesheet state, and a close during opening samples the panel’s current opacity and transform and continues from them. Every animation is awaited with `Promise.allSettled` behind a deadline of its duration plus 250ms, so a cancelled animation, a hidden tab, or a stalled animation start still finishes the close. Unmount cancels remaining animations and leaves no inline style on the card or the document body. Cards carry press feedback: `:active` scales to 0.98 over 120ms with the same ease-out curve, for pointer and touch alike, and reduced motion collapses it. Card containers have an inset edge without changing their dimensions. Fine-pointer hover adds a restrained violet border highlight that follows the pointer, with slight surface depth; touch retains the resting surface, focus remains explicit, and reduced motion removes transition duration. Hover, keyboard focus, and panel opening also replay the illustration once in place: the text shimmer sweeps a fixed 180px violet-tinted band across the glyphs at a constant 200px per second, so a short word and a long paragraph read at the same pace; `feature-replay.ts` measures each shimmer's width and sets its duration, and the band width in that module must match `--ft-shimmer-band`, and a pointer replay latches `data-replay` on the card until its `ft-` animations finish, so leaving mid-sweep does not cut it and re-entering does not restart it.

Expanded content repeats the title and summary, adds one focused static illustration, and explains the mechanism in at most 45 words. All illustrated people, conversations, identifiers, code, and outcomes are fictional and inert. The supporting order is notifications, semantic search, work-aware agent, shared connections, multiplayer queue, cloud computer, rich answers, teammate head start, and SDK. Examples continue the fictional Fathom onboarding-checklist story with Maya Chen, Leo Park, and Sam Rivera. Their portraits are AI-generated images stored in `src/lib/assets/demo/`. The SDK shows actual public Document, Heading, Paragraph, and Bold JSX beside its rendered result; the code is displayed without adding the SDK to the browser bundle or issuing requests. Build’s connected-tools detail includes a downloadable file alongside its draft PR. Notification batching concerns conversation replies, human search shows conversations, shared connections do not pool subscriptions, queues preserve authors, and conversation copies carry messages and attachments rather than computers. Cloud computer and chart results are fictional, not customer metrics. Alternative reasons and named commitments come from supplied discussion evidence. These examples demonstrate source-supported capabilities, not live agent or semantic-search experiments. Structured connections illustrate extracted relationships; MCP promises its existing conversation, Decision, and reply access. Provider subscriptions and limits belong to each connected member.

The browser captures `landing_feature_opened` once after the entry animation settles without a close request, with typed `feature_id`, `section_id`, and `surface` identifiers. Early dismissal captures nothing. Analytics failure cannot block the panel. Waitlist analytics retains its existing ownership; automatic demonstration playback emits no events.

## Elevation & Depth

Depth is a restrained hybrid. Each product frame casts a dithered violet light into the empty gap
above its top edge, drifting slowly and holding one static frame under reduced motion. Source-shaped product
dialogs and citation popovers retain their own structural shadows and backdrop treatment. Motion
supplies the larger sense of depth through camera transforms and chapter state changes; product surfaces
stay tonal and compact.

The closing mark uses rounded graphite pebbles with broad silver highlights and a local violet
rim. Its transparent scene shares the page ground. Broad procedural light panels and reflective,
softly rough material create the depth; the static SVG carries matching tonal face and edge
shading. This treatment belongs to the closing brand sculpture and does not change the compact
product surfaces.

### Shadow Vocabulary

- **Dithered light:** the `hero` preset and one preset per chapter in `dither/presets.ts`. A wide, centred elliptical glow rises from the frame's top edge, clipped to the space above it and quantized at two device pixels per cell. Every text block matching the placement's `avoid` selector is feathered out of the light, and a block that sits above the frame blocks its whole row, so the glow never sits beneath copy. The hero and Discuss use an 8×8 Bayer screen in `#8c65f0` with a `#b99cf9` core; Decide a coarser 4×4 Bayer in `#773aed`/`#9068f7`; Remember a line screen in `#9068f7`/`#b99cf9`; Build a halftone dot screen in the agent periwinkle `#7c80eb`/`#b99cf9`. The vertical radius clamps to the field's top bleed so the glow never clips at the field edge.
- **Dither stand-in:** a server-rendered CSS approximation of the same light, confined to the text-free gap directly above each frame (`--dither-gap`: hero 80/56/40px, chapters 96px, Decide 44px, stacked 32/20px). Fifteen layers of hard-stop elliptical gradients, each masked by an 8×8 Bayer tile holding the four cells added at that level, reproduce an ordered dither at two device pixels per cell in the preset's inks; engines without mask support show the unmasked soft gradients. It is what the page shows before hydration, while the canvas prepares, and whenever WebGL2 is missing or lost. On ready the canvas fades in over 480ms while the stand-in fades out over 360ms after a 120ms hold, so the light reads as extending upward; context loss reverses it over 420ms. Chapter stand-ins rest at the preset's idle opacity until their story starts.
- **Update run:** The docked run banner shares the published Decision's surface; no separate confirmation layer exists.
- **Citation popover:** `0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`, with a darkened blur treatment.

### Named Rules

**The Dithered Light Rule.** Atmospheric light is ordered-dithered, never blurred, and never painted beneath text. Soft shadows belong only to functional elevation such as dialogs and popovers.

**The Tonal Depth Rule.** Use shadow to separate an interaction state or fixed control; use dark
surface changes and spacing for ordinary product hierarchy.

## Shapes

The outer camera and product frame use gently rounded 12px corners. Product controls repeat 6px,
8px, and 12px radii; avatar and agent controls use full pills. Borders are 1px and quiet, with
the product's source tokens carrying most of the separation. The waitlist uses a 48px control height
in both hero and closing placements.

## Components

### Buttons

- **Shape:** Compact 8px corners and a 48px height for the waitlist; product buttons use 6–8px or source-shaped pill radii.
- **Primary:** Signal Violet with white text, 0 20px padding, and a 48px height. Hover darkens to `#6b31d5`; disabled states reduce opacity.
- **Hover / Focus:** Color transitions are short. Waitlist focus uses a white ring; product focus uses its ring token with a small offset.

### Inputs / Fields

- **Style:** The email field is 48px tall, uses a translucent white fill, a 1px white border at 15% opacity, 8px corners, and 16px horizontal padding.
- **Focus:** Border and ring opacity increase without changing layout. Pending and success disable the field while preserving the status line's reserved height.
- **Error / Disabled:** Recoverable errors remain explicit and keep the form footprint stable; disabled controls use reduced opacity and a default cursor.

### Navigation

- **Shared header:** `HomeHeader.svelte` renders the wordmark link and early-access action for the homepage and the error page.
- **Style:** The root header is 104px tall with 48px horizontal padding, Geist 14px links, and a 30px link gap. At 800px it is 80px tall with 24px padding and hides secondary links.
- **Chapter access:** Page scrolling and keyboard navigation remain native. Each feature card is one keyboard-focusable button with a named dialog; inert product frames have no playback controls. A skip link goes directly to early access; decorative product controls have no keyboard stops.

### Footer

`HomeFooter.svelte` closes the page in two bands on the same 1600px container and 72px, 24px, and
16px gutters as the closing invitation. The link band keeps the "Made by humans, together. With unreasonable care."
line beside the eleven-dot mark linking home, a nav with X, LinkedIn, and the hello@reintersect.com
address, and the user-supplied 12px postal address, set in the footer's 14px muted Geist greys
(`#8c8596`, `#b6adbf`) above a `#ffffff13` rule.
Legal pages and a copyright line are intentionally absent.

The wordmark band is last: the brand letterforms from `LogoWithText.svelte`, without the dots,
stroked at `#ffffff38` inside a `154 16 555 78` view box that crops the lowest 11% of the glyphs
against the page edge. The markup ships pre-hidden: every outline glyph carries `pathLength="1"` and
the band renders `data-draw="armed"`, so `footer-wordmark/index.ts` only triggers the draw once 35%
of the band is visible: 1600ms per glyph with a 70ms left-to-right stagger.
The second r is one derived outline: `ring-cut.ts` merges the source r with the ring that
frames its dot, so the draw-in traces a single continuous line around the cut arm. Fine
pointers reveal a second violet-stroked copy (`#7c4dee` to `#b99cf9`) through a 140-unit radial mask that follows the
cursor with the sculpture's exponential smoothing and fades out on leave. Reduced motion rests the
outline fully drawn and follows without lag; touch gets the draw-in only; hidden documents and open
feature panels suspend the loop. Without JavaScript or under reduced motion, CSS rests the outline
fully drawn, and the band adds no analytics.

### Closing Invitation

`ClosingInvitation.svelte` pairs the exact “Bring something / you’re building.” heading with the
existing invitation to start with one real project and the people working on it. It reuses
`Waitlist.svelte` with `surface="closing"`; successful signup remains the authoritative
`waitlist_joined` boundary. Decorative sculpture motion adds no analytics outcome.

`ClosingSculpture.svelte` reproduces the exact Reintersect mark as ten distinct rounded pebbles;
the eleven paths in the source logo include one duplicate. Preserve the source centers and
silhouette. A server-rendered metallic SVG keeps the settled mark present before graphics load
and under reduced motion, initialization failure, or context loss. Both visual layers are hidden
from assistive technology and never capture pointer events.

When prepared before entering view, the pebbles assemble once over 1.6 seconds. Fine-pointer
movement locally repels, lifts, and rocks individual pebbles; scrolling supplies a small spring
impulse. The camera stays fixed. Motion settles exactly and drawing stops at rest or under a
stationary pointer. Focus inside the invitation suppresses new motion input; hidden documents,
offscreen artwork, and open feature panels suspend drawing. Native scrolling and the form stay
available throughout. Rendering and verification details live in `DEMO_MOTION.md`.

### Error page

`src/routes/+error.svelte` renders `error/ErrorPage.svelte`, which shares the homepage world:
`HomeHeader.svelte`, the two-band footer, the `#080809` ground, and Geist. The composition repeats the
closing invitation's grid (copy 7fr, mark 5fr, 24px gap, 1600px container, 72/24/16px gutters, mark
above copy at 1100px and below) with the closing headline scale, the 18px `#aaa3b6` paragraph at
46ch, a 48px Signal Violet primary action, a footer-style secondary link, and a 13px `#8c8596`
status line after the actions. A 404 reads "These paths didn't cross." with "Go to the homepage" and
"Get early access"; every other status reads "This page didn't load." with a full-reload "Try again"
and "Go to the homepage".

`error/ErrorMark.svelte` reuses the closing sculpture with `holdAssembly` and the authored offsets in
`error/scatter.ts`: the ten pebbles rest scattered until the pointer enters or focus lands on the
home link, then settle into the exact mark over 1600ms with the 24ms stagger and stay assembled.
`error/ScatteredMark.svelte` is the server-rendered SVG of the same scattered pebbles; it stands in
before the scene is ready, whenever WebGL2 is unavailable, and under reduced motion, where the
assembly is instant. `src/error.html` is the static dark fallback for layout failures. The browser
captures `landing_error_viewed` once with `status`; the mark motion and footer add no events.

### Product Canvas

The source-shaped workspace keeps a 288px sidebar, 1px `#303036` edge, 12px radius, and
`Geist Variable` at 16px base size. Chapter cameras frame it at the available width and height.
The static hero uses responsive width and intrinsic content height. Fixture content remains local
and typed; the frame is where presentation ends and product fidelity begins.

### Decision and Citation

The Decision is a 12px card with compact uppercase metadata, readable 15px summary text, owner
chips, and a citation trigger. Desktop citations use a constrained popover; compact mobile citations
use a drawer. Remember demonstrates opening the source and returning to the conversation.
Update preserves the published Decision while a separate status shows the refresh in progress.

### Initiation and Agent Thread

Resolve and Execute illustrate the native Alt-click shortcut with the preset model selection,
so both start directly without an initiation dialog. Update starts directly from the Decision menu
in the same way, and the docked run banner reports it. The execution shortcut
creates no initial user message; the shared agent conversation starts with its assistant response
and retains its origin, later contributions from Leo and Sam, coding activity, checks, and a draft
PR. Build together returns to the original conversation with the Decision and completed task.

### Sharing image

`static/homepage-og.png` is a 2400 × 1260 capture of `src/lib/components/og/OgCard.svelte`, served in
development at `/__og`: the wordmark top-left (216px wide, 64px from the left and 44px from the top),
the desktop hero product frame from 176px down, 1072px wide so its left edge aligns with the wordmark,
clipped by the 1200 × 630 card on the `#080809` ground, and the hero dither preset rising 84px above
the frame so the light never sits beneath the wordmark. It is a rendered composition of the real
components, not raster art. `scripts/capture-og.ts` renders it headlessly under reduced motion with
SwiftShader and a capture-only `failIfMajorPerformanceCaveat` shim, and the output is byte-deterministic.

## Do's and Don'ts

### Do:

- **Do** preserve the source dashboard's 18rem (288px) sidebar and native component geometry when framing the product.
- **Do** preserve the locked Type hero copy, brand, supplied testimonial and attribution, closing heading, and footer wording. Metadata is owned by `src/lib/seo/index.ts`.
- **Do** preserve all four chapters on mobile and keep their explanations alongside reduced-motion final frames.
- **Do** use the shared waitlist's 48px controls and confirmed-success `waitlist_joined` boundary.
- **Do** verify native page scrolling, 50% visibility pause and resume, eight-second offscreen resets, panel suspension, viewport changes, pre-hydration hero layout, and visible native source states.

### Don't:

- **Don't** claim literal pixel identity when fictional demo content differs from the source product.
- **Don't** add dashboard queries, authentication, editor runtime, backend simulation, or private app content to the illustration.
- **Don't** add analytics for the decorative narrative; the existing waitlist events and confirmed-success capture boundary remain untouched.
- **Don't** replace the product canvas with generated raster art or let animation gate the waitlist CTA.
