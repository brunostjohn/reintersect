---
version: 1
slug: "src-routes-page-svelte"
primary_target: "src/routes/+page.svelte"
related_targets: ["src/lib/components/homepage/", "src/lib/components/scenes/", "src/lib/components/replica/", "src/lib/components/after/"]
---

# Surface: Homepage

Mode: Persuade. Shape brief: `reintersect-landing-oncemore-shape.md` (2026-10-19), seed key `405df34f`. This brief
replaces the September scroll-scrubbed chapters and their playback model.

## Direction contract

THESIS: One app canvas carries the whole story. The hero shows the full app at work, and every later scene is the same app with the camera zoomed onto the moment that matters. The record forms out of ordinary chat, then answers a question nobody tagged.

OWN-WORLD: `#080809`, Geist, off-white copy, one violet action, violet ordered dither in the text-free gaps above frames. The replica keeps the dashboard's exact dark tokens, geometry, typography and icons; the camera crops and scales but never restyles.

STORY: Hero (the Product chat streams, sorts into conversations, then the Board lens), then It already knows (Sam's sheet nobody linked answers Maya's question), Know what's waiting on you (the catch-up strip), Keep the decision (Agreed becomes a Decision with its sources), The whole team works with the same agent (one run, Leo and Sam steering, a draft PR back), and It remembers why (three weeks later, Priya asks and gets a cited answer). Then the testimonial, the bento, the FAQ, the first ten minutes and the close.

FIRST VIEWPORT: Desktop 1440 × 900: the sticky 72px header (logo; About, Sign in and the violet "Get early access"), the hero copy in two bottom-aligned columns (eyebrow and the two-line "Get back to building." left; subtitle, CTA row, code microcopy and the backers line right), a dither gap, then the app frame from about y 480 with the sidebar and the first chat rows sorting. If it doesn't fit, the headline shrinks, never the frame. Phone 390 × 844: a 56px header, the copy stack with a full-width violet button and "Talk to us" as a text link, the CTA above the frame at about y 470, a 40px dither gap, then the compact app frame.

FORM: Camera tour (seed `405df34f`), code-led with no comps. Native canvas 1280 × 820 with the 288px sidebar; the hero at fit scale, scenes at 1.4× to 1.8× on their moment. Travel takes 600ms on `cubic-bezier(0.77, 0, 0.175, 1)`, and reading holds start once travel settles.

FINISH: Production fidelity for `/`, `/about` and `/compare/slack`. Every string comes from `src/lib/copy/` and passes the plan's truth fences; metadata is owned by `src/lib/seo/`. Unreviewed is unfinished: the build ends with the orchestrator's browser QA at 1440 and 390, CI on a ready PR, and the UI ledger.

## Playback model

- One scene plays at a time, chosen by the coordinator in `src/lib/components/scenes/engine/coordinator.ts`.
- A scene starts once half its frame has been visible for 200ms and pauses below half. The hero starts at 30% so it plays on load on short laptops. A hidden document pauses it.
- After eight seconds fully offscreen, the scene resets to its finished, unplayed state and plays from the top on return.
- A scene plays once and holds its final frame until Replay.
- Every scene shows Pause/Play, Replay and beat dots as real buttons outside the inert frame. Pause is sticky until Play. Replay and the dots claim playback at once; a dot seeks to its beat and keeps a manual pause.
- The server renders each scene's finished frame, readable with JavaScript off and on first paint. Reduced motion shows the finished frame, hides Pause/Play and the cursor, and turns the dots into a stepper.
- Missing or lost WebGL shows the CSS dither stand-in. Only the playing scene's field animates.
- Controls emit `landing_demo_controlled`, and the first eligible moment of each scene `landing_scene_reached`.

## Contract

Audience and copy are those in `PRODUCT.md` and `src/lib/copy/`. `Homepage.svelte` composes the header, the hero, the five scene sections, the testimonial, the bento, the FAQ, the first ten minutes, the close and the footer, and owns the page's single scene coordinator. Each scene is a timeline, a canvas and a section under `src/lib/components/scenes/<scene>/`; the engine guide in `src/lib/components/scenes/engine/README.md` documents timelines, the camera, the cursor, and dither cues.

Frames are inert, `aria-hidden` and `data-nosnippet`. Each scene's heading and line stay in document flow, and its narration is the figure caption. Phones get the compact app layout at 1× in a `min(70svh, 600px)` window with no inner scroll.

## Anti-goals

No scroll-scrubbing, sticky or pinned story sections, or snapping. No feature cards with dialogs, carousels or swipe rails. No paragraphs beside moving frames. No light under text and no soft blooms. No Slack UI replica anywhere.

## Acceptance

Verify the first viewport at 1440 and 390, every scene's SSR finished frame, playback eligibility and offscreen reset, Pause/Play, Replay and seeking, and reduced motion. Compare the replica against the dashboard source. Confirm no horizontal overflow at 390 and 320 and that every CTA works without JavaScript.

## Current validation boundary

This document describes the 2026-10-19 rebuild. No browser, test, typecheck or build result is recorded here yet; the orchestrator's QA pass owns them.
