---
name: Reintersect Homepage
description: The selected Type opening for the root homepage, built around a static product preview and four source-faithful demonstration chapters.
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
  demo-replay:
    backgroundColor: "rgb(9 9 11 / 0.78)"
    textColor: "{colors.foreground}"
    rounded: "{rounded.pill}"
    padding: "0 12px"
    height: "32px"
---

# Design System: Reintersect Homepage

## Overview

**Creative North Star: "The Product in the Dark"**

The homepage makes the working product the visual object. A dark neutral stage leaves room for the
dashboard to carry the spectacle, while off-white Geist and a restrained violet signal keep the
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

- **Signal Violet** (`{colors.accent-violet}`): Waitlist submission, product post action, and the primary interactive signal.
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

The Type opening pairs the locked headline and paragraph with the shared waitlist. Public navigation presents the early-access action. A separate static hero preview sits beneath them. Discuss, Decide, Remember, and Build together follow as four ordinary page sections, each with its existing title, introduction, main product demonstration, and compact illustrated feature bento. The supplied testimonial appears after Decide as one centred group: Konstantin's portrait drawn live through the page's dither screen beside the quote and its signature. The nine-card “The rest of Reintersect.” showcase follows the chapters and precedes the closing waitlist and the two-band footer.

`HeroPreview.svelte` renders desktop and compact product layouts during SSR. `hero-preview.css` selects them with container queries, so the first paint does not depend on a JavaScript width measurement. The hero starts at the top of the conversation. Desktop shows the complete published Decision and completed agent card inside its open Agents group; phones use a 400–480px teaser with a bottom fade, keeping the conversation and Decision headings readable, and the frame keeps its 1px edge and 12px corners so the light above it meets a rounded card. Replies are omitted from this static excerpt. Desktop product height follows its content; fully published Decision stacks and their conversation slots use intrinsic height and normal flow, avoiding a zero-height SSR card followed by a hydration shift.

`Homepage.svelte` owns the page and one viewport coordinator. `chapters.ts` owns the four sections' copy. Each `ChapterDemo.svelte` owns elapsed time, completion, reset handling, and lazy playback loading. `chapter-timeline.ts` maps local elapsed time to fixture state and cursor cues. `ProductScene.svelte` frames that chapter's product canvas; `StoryCursor.svelte` measures targets only within that frame. `DitherField.svelte` and `dither/` own the WebGL2 light spill: `Homepage.svelte` places one behind the hero preview stage and `ChapterDemo.svelte` places one behind each demo frame, dim until that chapter's story has started. Chapters carry no hairline separators; spacing and each frame's light mark the section starts.

Native page scrolling is preserved. `chapter-coordinator.ts` and `visibility.ts` select at most one eligible demonstration. At least 50% of the actual frame must remain visible for 200ms before playback starts or resumes; dropping below 50% pauses immediately. Eight continuous seconds at zero visibility marks a restart, applied on return before eligibility. Shorter absences retain elapsed time. Completed demonstrations hold while visible and use the same offscreen reset rule. Hidden documents and open feature panels suspend playback without manufacturing an offscreen absence. Visible captions and Pause or Resume buttons are removed; each figure retains an assistive description. A decorative beat rail below each frame carries one segment per reading beat and fills from that chapter's elapsed clock, and a finished chapter offers one Replay control in the frame's bottom-right corner. Replay restarts the chapter immediately, bypassing the 200ms dwell, outranking a more visible neighbour, and moving focus to the figure. Reduced motion shows the rail complete and no Replay control.

`chapter-playback.ts` loads GSAP Core lazily on the client and advances a paused local timeline. It does not capture wheel or touch gestures, tween page scroll, or load scroll plugins. Unmounting removes playback timelines, observers, listeners, and pending work. Reduced motion and playback import failure show static final frames with the same chapter introductions and feature cards. Automatic playback adds no product analytics events; the deliberate Replay control captures `landing_chapter_replayed` with its `chapter_id`.

Feature cards and illustrations render during SSR. Narrow waitlist helpers preserve their reserved wrapped height.

The closing invitation is a spacious finale on the continuous dark page ground. Above 1100px,
a centered container (maximum 1600px, 72px side gutters) pairs the copy and dimensional mark in
7fr/5fr columns with a 24px gap. The artwork occupies 500–620px of height beside the invitation.
At 1100px and below, the mark precedes the copy in a single column with 24px gutters. It keeps
its 394:421 frame, spans clamp(320px, 40cqw, 420px), and offsets the frame's 26-unit bleed so the
leftmost pebbles share the copy's left edge. Below 600px it spans clamp(220px, 62cqw, 320px) and
gutters reduce to 16px. The shared form has a desktop maximum width of 560px and fills the phone
column. The two-line heading, real-project paragraph, and form remain readable without waiting
for graphics.

Chapter frames retain the dashboard's 18rem sidebar and native component geometry inside a camera that fits the available space. Wider frames can show the full workspace; narrower frames focus the main pane. The hero uses CSS responsiveness with an intrinsic desktop layout and bounded mobile crop. Chapter cameras transform a fixed native canvas without changing its layout height while zooming; the frame border stays outside that transform. Reading holds start after content and framing settle. Camera travel uses 400ms and pane travel 300ms with cubic-bezier(0.77, 0, 0.175, 1); product transitions retain their native 180–360ms timings. Visible targets stay in place: the pane moves only enough to reveal clipped content. Cursor travel takes 450ms, overlapping the last 450ms of the previous reading hold, and caches its destination before the action mutates the DOM. Click feedback shrinks the cursor to 88% over 160ms. Native shimmers use the same local elapsed time and freeze with playback. The product frame retains a 12px radius. Compact Update sheets align their heading, optional note, helper text, and actions to a shared 16px horizontal inset. A docked update banner offsets the published Decision by its measured layout height minus one overlapping border pixel. The Decision’s top corners flatten with the update presence and return to 12px when the banner leaves.

Mobile keeps all four chapters in document flow in the compact app layout.

The settled reading holds, focus policy, source visits, and native entrance timings are documented
in [DEMO_MOTION.md](./DEMO_MOTION.md), together with the completed desktop and compact playback
validation.

## Feature discovery

`features.ts` owns 25 landing-local, typed feature definitions: Discuss 4, Decide 5, Remember 3, Build 4, and Supporting 9. Discuss and Build keep two-by-two desktop grids. Remember keeps its wide lead above two cards. Decide uses one row of five cards at homepage-container widths of at least 1280px and two rows from 1101px to 1279px, with compact horizontal search and history cards on the second row. The supporting showcase mixes wide anchors with smaller cards across a maximum width of 1296px. At 1280px and above, notifications spans two rows beside short search and work-aware-agent cards; cloud computer and SDK use wide horizontal cards alongside smaller team and output cards. From 1101px to 1279px, supporting cards use three columns with double-width anchors. At 1100px and below, every section becomes a native swipeable, snapping card row: one full card below 600px, two from 600px to 849px, and three from 850px to 1100px, retaining a glimpse of the next card when more remain. A named outer homepage container keeps narrow desktop columns in their desktop grid. Desktop side-by-side chapters share a bottom edge between the demo frame and bento. When the demo is taller, the heading group and bento spread to its top and bottom; when it is shorter, the demo aligns to the bottom. No chapter sticks during scroll. Decide places its bento below the demo on desktop, and vertically centers the subtitle against its heading. Stacked chapters at 1100px and below follow heading, demo, then cards in both document and visual order. On those stacked layouts the heading group keeps 56px (48px under 600px) above the demo frame so the dithered light between them stays visible past the heading's feather, and the SSR stand-in band matches that gap. Each chapter owns one card row; desktop grid placement preserves the side-by-side composition and common bottom edge. Every collapsed card has its approved title, one-sentence summary, a product-fragment illustration, and consistent expand affordance. Each illustration is a real dashboard fragment at 1:1 product scale, built from the dashboard component’s own class values rather than the landing replica’s approximations, and placed on a flush darker stage that crops it like a camera: fragments bleed off the right or bottom edge, and text cuts mid-word instead of wrapping inside the stage or truncating. Fragments are at least as wide as the product column they come from, so a line wraps only where the product would wrap it. Each card uses one compositional move so neighbouring cards differ: a crop with a product state, a control under the page cursor with its result beneath, stacked product rows, a zoomed product object (notifications only), or source beside its rendered result. Nothing is invented: no pills, icons, badges, or chrome the product does not render. Fine-pointer hover, keyboard focus, and panel opening replay the fragment once using in-place primitives only (text shimmer, brightness pulse, button press, violet ping, caret blink); nothing translates or scales in from another position, and reduced motion disables the replay. The text shimmer sweeps a fixed 180px violet-tinted band across the glyphs at a constant 200px per second, so a short word and a long paragraph read at the same pace; `feature-replay.ts` measures each shimmer's width and sets its duration, and the band width in that module must match `--ft-shimmer-band`; a pointer replay latches `data-replay` on the card until its `ft-` animations finish, so leaving mid-sweep does not cut it and re-entering does not restart it. Readable-by-agents keeps both chain rows muted so the sweep paints one colour. Illustrations live in `features/<Name>Art.svelte`, registered per section in `features/<section>.ts` and merged into the exhaustive `ILLUSTRATIONS` map that `FeatureIllustration.svelte` renders; the shared stage, product tokens, and replay primitives live in `feature-illustration.css`. Phone and tablet rails extend to the viewport edges, retaining the page inset for the first card and a glimpse of the next. Every card in a scrolling row shares the same illustration-stage height so the boundary above its title stays aligned: 260px for Decide and Supporting, 184px for the other chapters. Visible rails advance every six seconds through the remaining cards once and stop when the final visible group is reached. Keyboard focus, pointer interaction, hidden documents, open panels, and reduced motion suspend automatic progression. The rows have no visible playback controls. Expanded illustrations invert the card crop: the same fragment is laid out in normal flow at the stage's full width with the stage inset as its only margin, wraps where the dashboard wraps, keeps only the dashboard's own single-line ellipsis truncation, anchors overlays inside in-flow parents, stacks side-by-side pairs below a 520px stage, and takes its height from its content, so nothing crosses the art box at any panel width from the 320px sheet to the 760px dialog. The explanation and artwork share an internal scroll area while the close button remains reachable. The page communicates conversation → Decision → execution without opening a card.

`FeaturePanel.svelte` reuses the shared Dialog primitives for naming, focus trapping, scroll locking, outside dismissal, and Escape. One panel opens at a time. Desktop width is capped at 760px; below 768px the same primitive presents a bottom sheet capped at 88dvh with safe-area padding and internal scrolling. Escape, the backdrop, the close control, and the dialog primitive's own open change all route into one close request; the first request wins and later ones are ignored, so a second dismissal during the exit cannot strand the panel. The request always completes: the panel unmounts, focus returns to the source card without scrolling from one restoration point after the focus trap is torn down, the scroll lock is released, and coordinator suspension ends.

Three decorative surfaces accept touch as well as the mouse: the closing sculpture, the footer wordmark, and the testimonial portrait. A finger drives exactly what the mouse drives (the pebbles' radial push, the wordmark spotlight, the portrait key light and lens) through one shared recogniser in `touch-gesture.ts`: a `pointerdown` from a touch or pen engages the surface and captures the pointer, every move follows the finger, and lifting releases it. A lift within 250ms and 8px is a tap, whose release is deferred by a 600ms linger so the effect pulses; anything else is a drag, and the pebbles also receive a flick impulse from the release velocity. Each surface sets `touch-action: pan-y` under `(pointer: coarse)`, so a vertical swipe that starts on it still scrolls the page and the browser's `pointercancel` releases the effect; the sculpture stage and error mark flip `pointer-events` on for coarse pointers only. Reduced motion keeps each surface's existing branch: no sculpture scene, and the wordmark and portrait snap without easing. The mouse paths are unchanged and remain gated to fine pointers.

`feature-motion.ts` uses WAAPI on the `.feature-panel` element and the backdrop alone; it never hides, clones, or clips the source card. At 768px and wider, pointer activation fades the panel from 0 to 1 and scales it from 0.96 to 1 over 200ms with `cubic-bezier(0.23, 1, 0.32, 1)`. Its transform origin is the source card’s centre clamped into the panel box, and it starts at most 24px along the straight line toward that centre. Closing reverses to scale 0.97 over 150ms. The backdrop fades in over 160ms and out over 140ms. Below 768px the whole panel slides from `translateY(100%)` over 280ms and leaves over 240ms with `cubic-bezier(0.32, 0.72, 0, 1)`, and the card stays visible beneath the backdrop. Keyboard activation changes opacity alone over 120ms in both directions, and reduced motion changes opacity alone, 160ms in and 140ms out. The mode is resolved again at close, so a breakpoint change between opening and closing exits with the current layout’s own motion. Entry animations hold no fill, so a cancelled entry rests at the panel’s stylesheet state, and a close during opening samples the panel’s current opacity and transform and continues from them. Every animation is awaited with `Promise.allSettled` behind a deadline of its duration plus 250ms, so a cancelled animation, a hidden tab, or a stalled animation start still finishes the close. Unmount cancels remaining animations and leaves no inline style on the card or the document body. Cards carry press feedback: `:active` scales to 0.98 over 120ms with the same ease-out curve, for pointer and touch alike, and reduced motion collapses it. Card containers have an inset edge without changing their dimensions. Fine-pointer hover adds a restrained violet border highlight that follows the pointer, with slight surface depth; touch retains the resting surface, focus remains explicit, and reduced motion removes transition duration.

Expanded content repeats the title and summary, adds the same product fragment fully contained with more of it visible and one replay on open, and explains the mechanism in at most 45 words. All illustrated people, conversations, identifiers, code, and outcomes are fictional and inert. The supporting order is notifications, semantic search, work-aware agent, shared connections, multiplayer queue, cloud computer, rich answers, teammate head start, and SDK. Examples continue the fictional Fathom onboarding-checklist story with Maya Chen, Leo Park, and Sam Rivera. Their portraits are AI-generated images stored in `src/lib/assets/demo/`. The SDK shows actual public Document, Heading, Paragraph, and Bold JSX beside its rendered result; the code is displayed without adding the SDK to the browser bundle or issuing requests. Build’s connected-tools detail includes a downloadable file alongside its draft PR. Notification batching concerns conversation replies, human search shows conversations, shared connections do not pool subscriptions, queues preserve authors, and conversation copies carry messages and attachments rather than computers. Cloud computer and chart results are fictional, not customer metrics. Alternative reasons and named commitments come from supplied discussion evidence. These examples demonstrate source-supported capabilities, not live agent or semantic-search experiments. Structured connections illustrate extracted relationships; MCP promises its existing conversation, Decision, and reply access. Provider subscriptions and limits belong to each connected member.

The browser captures `landing_feature_opened` once after the entry animation settles without a close request, with typed `feature_id`, `section_id`, and `surface` identifiers. Early dismissal captures nothing. `landing_ornament_touched` records the first engagement of each gesture per surface per page view, with closed `surface` (sculpture, wordmark, portrait), `gesture` (tap, drag, hover), and `pointer_type` (touch, pen, mouse) values; touch gestures report at release, and a mouse hover reports when the effect first engages. Analytics failure cannot block the panel. Waitlist analytics retains its existing ownership; automatic demonstration playback emits no events, and the Replay control captures `landing_chapter_replayed` with its `chapter_id`.

## Elevation & Depth

Depth is a restrained hybrid. Each product frame casts a dithered violet light into the empty gap
above its top edge, drifting slowly and holding one static frame under reduced motion. Source-shaped
product dialogs and citation popovers retain their
own structural shadows and backdrop treatment. Motion supplies the larger sense of depth through
camera transforms and chapter state changes; the product's internal surfaces stay tonal and compact.

The closing mark uses rounded graphite pebbles with broad silver highlights and a local violet
rim. Its transparent scene shares the page ground. Broad procedural light panels and reflective,
softly rough material create the depth; the static SVG carries matching tonal face and edge
shading. This treatment belongs to the closing brand sculpture and does not change the compact
product surfaces.

### Shadow Vocabulary

- **Dithered light:** the `hero` preset and one preset per chapter in `dither/presets.ts`. A wide, centred elliptical glow rises from the frame's top edge, clipped to the space above it and quantized at two device pixels per cell. Every text block matching the placement's `avoid` selector is feathered out of the light, and a block that sits above the frame blocks its whole row, so the glow never sits beneath copy. The hero and Discuss use an 8×8 Bayer screen in `#8c65f0` with a `#b99cf9` core; Decide a coarser 4×4 Bayer in `#773aed`/`#9068f7`; Remember a line screen in `#9068f7`/`#b99cf9`; Build a halftone dot screen in the agent periwinkle `#7c80eb`/`#b99cf9`. The vertical radius clamps to the field's top bleed so the glow never clips at the field edge.
- **Dither stand-in:** a server-rendered CSS approximation of the same light, confined to the text-free gap directly above each frame (`--dither-gap`: hero 80/56/40px, chapters 96px, Decide 44px, stacked 32/20px). Fifteen layers of hard-stop elliptical gradients, each masked by an 8×8 Bayer tile holding the four cells added at that level, reproduce an ordered dither at two device pixels per cell in the preset's inks; engines without mask support show the unmasked soft gradients. It is what the page shows before hydration, while the canvas prepares, and whenever WebGL2 is missing or lost. On ready the canvas fades in over 480ms while the stand-in fades out over 360ms after a 120ms hold, so the light reads as extending upward; context loss reverses it over 420ms. Chapter stand-ins rest at the preset's idle opacity until their story starts.
- **Dithered image:** `DitherImage.svelte` mounts `dither/image-field.ts`, which draws a texture through the same Bayer screen with `dither/image-shader.ts`. Every cell is opaque: the frame ground `#09090b`, `#773aed` mid-tones, `#b99cf9` lights, and `#eeedef` highlights from the `portrait` preset in `dither/image-presets.ts`. The chapters' fbm breath drifts across the picture and a fine pointer moves a key light that rests at 35% / 25% of the frame; `static` motion draws one frame. A fine pointer also opens a lens. `image-lens.ts` owns its radii and easing: the lens opens to full on the first frame of a hover and eases shut over `DITHER_LENS_EASE_MS`, and the field publishes its centre and radii to the frame element as `--dither-light-x`, `--dither-light-y`, `--dither-lens`, `--dither-lens-core`, and `--dither-open` while passing the same core radius to the shader. The key light plateaus to that core radius and its reach tightens from `lightRadius` to `haloRadius` while the lens is open, so its brightest visible band lands at the rim rather than under it. The pointer is tracked page-wide while the frame is on screen, not only over the frame, so the lens is already in position before the cursor crosses the edge and enters as a clipped sliver rather than appearing. Its reach is the frame inflated by the lens radius: inside that, the lens sits on the pointer itself and the light chases it at `DITHER_LIGHT_CHASE_MS` clamped to the frame edge, so the highlight trails the lens and catches up rather than snapping. Leaving the reach shuts the lens while it keeps following the cursor away, and the light returns to rest only once the lens has closed. A pointer event that did not move is the browser re-testing hover under a still cursor, and one within `DITHER_SCROLL_GUARD_MS` of a scroll is the frame moving rather than the pointer, so a synthesised hover never opens the lens by itself. Scroll is the second way the cursor reaches the frame: one coalesced frame per scroll burst re-reads the last cursor position against the fresh frame rectangle through `dither/lens-scroll.ts`, so the lens holds its place under a still cursor, opens when a scroll carries the frame under it, and releases when the scroll carries the frame away. Suspension, a hidden document, leaving the viewport, a cancelled pointer, and context loss all park the lens shut, so it never freezes open. SSR, no WebGL2, and context loss show `src/lib/assets/testimonials/konstantin-wohlwend-dither.png`, one pixel per cell, captured from the live shader.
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

- **Style:** The root header is 104px tall with 48px horizontal padding, Geist 14px links, and a 30px link gap. At 800px it is 80px tall with 24px padding and hides secondary links.
- **Chapter access:** Page scrolling and keyboard navigation remain native. Each feature card is one keyboard-focusable button with a named dialog; the only control an inert product frame offers is the labelled Replay button a finished chapter shows, and its beat rail is decorative and hidden from assistive technology. A skip link goes directly to early access; decorative product controls have no keyboard stops.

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
the band renders `data-draw="armed"`, so the strokes are dashed away before hydration and
`footer-wordmark/index.ts` only triggers the draw once 35% of the band is visible: 1600ms per glyph
with a 70ms left-to-right stagger.
The second r is one derived outline: `ring-cut.ts` merges the source r with the ring that
frames its dot, so the draw-in traces a single continuous line around the cut arm. Fine
pointers reveal a second violet-stroked copy (`#7c4dee` to `#b99cf9`) through a 140-unit radial mask that follows the
cursor with the sculpture's exponential smoothing and fades out on leave. Reduced motion rests the
outline fully drawn and follows without lag; touch gets the draw-in only; hidden documents and open
feature panels suspend the loop. Without JavaScript or under reduced motion, CSS rests the outline
fully drawn, and the band adds no analytics.

### Testimonial

`testimonial/Testimonial.svelte` sets the section as one centred group in the chapter container: a
product-material portrait frame (1px `#303036`, 12px, `#09090b`; 300px, 240px at 1100px and below, 200px and stacked left-aligned below 600px) beside a quote column of at most 620px with a 56px gap. The quote keeps the
dark-and-bright setting: `#b9b5c1` at `clamp(24px, 2.1cqw, 30px)`, weight 450, 1.42 line height,
`-0.028em`, two paragraphs, with "I got my full days back." in `#eeedef` at weight 550. The signature
under the quote is the name, then "Founder & CEO, Hexclave (YC S24)" with Hexclave's mark drawn in
`currentColor` (`HexclaveMark.svelte`) and the batch in `#8e8997`. Text never animates except the
payoff's one sweep (`testimonial/reveal.ts`): the phrase is grey when the section mounts and the white
sweeps across it once the portrait's centre has crossed the middle of the viewport and the payoff line
is on screen. The portrait is Konstantin's supplied photo, cropped
to head and shoulders, rendered live by the dithered-image engine with the page's drift and a
pointer-following key light; `src/lib/assets/testimonials/konstantin-wohlwend-dither.png` stands in before the
canvas is ready and wherever WebGL2 is unavailable. A fine pointer opens a 114px lens on the cursor
that reveals the undithered photo through a radial mask feathered from a 90px opaque core, with the
key light gathered into a ring just outside that rim. The lens opens on the first frame of the hover,
is already placed as a sliver before the cursor crosses the border, and leaves with the cursor
rather than sticking at the frame edge. Scrolling moves the frame rather than the cursor, so every
scroll re-reads the cursor against the frame and carries the lens with it: it stays on the same
part of the face, opens when a scroll brings the face under the cursor, and releases when the
scroll takes it away. The lens layer renders from the
same `?enhanced` import the shader already uses as its texture and is lazily loaded, so it adds no
download and nothing is fetched before the section is near. Touch, coarse pointers, print, forced
colours, engines without `mask-image`, and the WebGL fallback all keep the dithered screen alone.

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
movement locally repels, lifts, and presses individual pebbles, tilting the edge nearest the
pointer away from the viewer; scrolling supplies a small spring impulse. The camera stays fixed.
Motion settles exactly and drawing stops at rest or under a stationary pointer. Focus inside the
invitation suppresses new motion input; hidden documents, offscreen artwork, and open feature
panels suspend drawing. Native scrolling and the form stay available throughout. Rendering and
verification details live in `DEMO_MOTION.md`.

### Product Canvas

The source-shaped workspace keeps a 288px sidebar, 1px `#303036` edge, 12px radius, and
`Geist Variable` at 16px base size. Chapter cameras frame it at the available width and height.
The static hero uses responsive width and intrinsic content height. Fixture content remains local
and typed; the frame is where presentation ends and product fidelity begins.

### Native Source Reference

Treat the actual dashboard as the literal visual reference. Reproduce its DOM structure, spacing,
typography, controls, and responsive states with local fixtures. Adjust the camera around those
surfaces rather than inventing marketing versions of the app. A fictional story does not establish
pixel identity or authorize a new product control.

Primary references, relative to the repository root:

- Shell and sidebar: `apps/dashboard/src/routes/(app)/+layout.svelte` and `apps/dashboard/src/lib/components/ui/sidebar/`. The app layout overrides the shared sidebar default to 18rem.
- Composer: `apps/dashboard/src/lib/components/composer/ComposerFrame.svelte`, `TeamSelector.svelte`, `SimilarConversations.svelte`, and `SimilarConversationRow.svelte` in that directory.
- Conversation: `apps/dashboard/src/lib/components/teams/postView/PostView.svelte`, `Header.svelte`, `Author.svelte`, `ConversationEventRow.svelte`, `Reply.svelte`, `Subreply.svelte`, and `ReplyCounter.svelte` in that directory.
- Decision and initiation: `apps/dashboard/src/lib/components/teams/postView/PublishedDecision.svelte`, `DecisionRunStatus.svelte`, `DecisionCardFooter.svelte`, `ResolveConversationDialog.svelte`, and `ExecuteConversationDialog.svelte` in that directory.
- Citations: `packages/tiptap-svelte/src/svelte/marks/provenance/`, including `CitationSource.svelte`.
- Agent work: `apps/dashboard/src/lib/components/teams/postView/agentRuns/AgentRunCard.svelte`, `apps/dashboard/src/lib/components/agents/conversation/StartedFromChip.svelte`, `apps/dashboard/src/lib/components/agents/rows/AgentConversationRow.svelte`, and `apps/dashboard/src/lib/components/agents/parts/CodingToolActivity.svelte`.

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

## Do's and Don'ts

### Do:

- **Do** preserve the source dashboard's 18rem (288px) sidebar and native component geometry. The desktop hero uses intrinsic height; mobile uses a bounded teaser and chapter height follows the available viewport.
- **Do** preserve the locked Type hero copy, brand, supplied testimonial and attribution, closing heading, and footer wording. Metadata is owned by `src/lib/seo/index.ts`.
- **Do** preserve all four chapters on mobile and keep their explanations alongside reduced-motion final frames.
- **Do** use the shared waitlist's 48px controls and confirmed-success `waitlist_joined` boundary.
- **Do** verify native page scrolling, 50% visibility pause and resume, eight-second offscreen resets, panel suspension, viewport changes, pre-hydration hero layout, and visible native source states.

### Don't:

- **Don't** claim literal pixel identity when fictional demo content differs from the source product.
- **Don't** add dashboard queries, authentication, editor runtime, backend simulation, or private app content to the illustration.
- **Don't** add analytics for the decorative narrative; the existing waitlist events and confirmed-success capture boundary remain untouched.
- **Don't** replace the product canvas with generated raster art or let animation gate the waitlist CTA.
