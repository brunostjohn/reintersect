---
version: 1
slug: "src-routes-page-svelte"
primary_target: "src/routes/+page.svelte"
related_targets: ["src/lib/components/homepage/"]
---

# Surface: Homepage

Mode: Persuade. The selected Type opening is promoted at `/`. The root homepage owns the dark
neutral product story.

## Direction contract

THESIS: Make the authentic Reintersect interface the visual object: a question becomes a sourced Decision and explicitly requested agent work.

OWN-WORLD: Dark neutrals, off-white Geist, restrained violet perimeter light. The product keeps its exact source typography, geometry, controls, and colors.

STORY: Compose, Surface, Discuss, Decide, Remember, Execute, Build together, and Complete. One guest-access conversation connects the earlier permissions work, human discussion, Decision, citations, Update, shared agent work, draft PR, and final return.

FIRST VIEWPORT: Type places the app beneath a two-column headline and waitlist. The persistent workspace carries the story before the supplied testimonial, Discuss/Decide/Do supporting excerpts, practical capabilities, closing waitlist, and footer.

FORM: Code-led. The selected Type composition uses the shared story, flat fixtures, native product references, lower page, and waitlist. Native document scroll determines camera pose, captions, cursor, typing, status, and every product state. Stopping scrolling stops the narrative; reverse scrolling and direct seeks restore the same state.

FINISH: The Type opening remains at `/` with its locked hero, testimonial attribution, closing heading, and footer; metadata is owned by `src/lib/seo/index.ts`. The scroll revision requires fresh browser validation.

## Contract

Audience and copy remain those in `PRODUCT.md`. Flat typed fictional data and semantic DOM reproduce the actual `apps/dashboard` markup, using shared UI primitives where appropriate. The dashboard is the literal reference for geometry, typography, controls, and responsive states. The outer camera may frame the product without redesigning its internals. The illustration has no dashboard queries, authentication, editor runtime, private content, or backend simulation.

`Homepage.svelte` measures normalized runway progress. `chapters.ts`, `story.ts`, and `camera.ts` own the chapter sequence, deterministic product state, and framing. `StoryCursor.svelte` follows measured targets; `StoryTranscript.svelte` provides the linear narrative. There is no elapsed-time playback or Pause/Replay UI.

The desktop canvas is 1280 × 820px with a 288px sidebar. The dashboard layout's 18rem override supersedes the initial 256px assumption from the shared primitive default. Camera transforms are native to the outer presentation and do not restyle the product. Review compares source geometry, typography, spacing, and interaction structure; different fictional content prevents a literal pixel-diff claim. The scoped source component map is in `src/lib/components/homepage/DESIGN.md`.

Mobile retains the same chapters in the focused compact layout.

The animated stage is decorative, `aria-hidden`, and inert. The transcript remains available to assistive technology and becomes visible in ordinary document flow with reduced motion; the moving stage is then hidden. There is no visible example-workspace label. Both mobile treatments must avoid horizontal overflow and retain readable product states.

Reuse the shared tested waitlist with success/error states and confirmed-success hero/closing attribution. Its existing events remain untouched. No new analytics are needed for the decorative narrative. Focused waitlist coverage includes duplicate submits, validation and thrown errors, and preserving confirmed success when analytics fails; it does not establish live email delivery. Proof: supplied Konsti quote verbatim.

## Acceptance

Verify root-route desktop, narrow, and phone framing plus both development mobile treatments.
Check forward and reverse scrolling, arbitrary seeks, paused scrolling, resize, and font geometry.
Compare rendered composer, discussion, Decision, citation, initiation, agent card, and shared agent
states against the native source. Two teammate contributions must be legible before the agent result.
Reduced motion must expose all eight transcript chapters without the moving stage. Keep the skip link,
waitlist, navigation, and the metadata from `src/lib/seo/index.ts` intact. Final mobile selection remains a user decision.

## Current validation boundary

The documentation was reconciled with the current scroll implementation. Story tests now cover
deterministic state and chapter ordering. Fresh browser captures, source parity, responsive framing,
and reduced-motion checks belong to the current implementation review; the earlier record below
does not establish those results. This documentation update makes no new browser or delivery claim.

## Historical validation record: prior playback implementation

The following evidence belongs to the previous Type promotion. Its timed playback, interactive
fixture controls, test counts, and mobile layout have since changed and require fresh validation.

- Focused tests: 40 passed, comprising 34 story/camera tests and 6 waitlist tests. The camera tests now cover only the selected Type opening.
- Typecheck: 0 errors and warnings. Focused Biome checks cover 31 files; whitespace checks cover 7 changed source files; changed Svelte components have no autofixer issues.
- Build: `pnpm --filter @reintersect/landing build` passed with the final sharing image. Existing optional dependency and chunk warnings remain.
- Root motion: 1440px and 776px Pause/Replay checks show replies at 0, frozen at 0 while paused, and completed at 3 after Play, with document position unchanged. The native 1280 × 820 canvas and 288px sidebar are retained.
- Root responsive evidence: 1440px, 776px, and 390px captures have no overflow or opening selector. Reduced motion at 390px retains eight later scenes and has no camera, playback controls, or authored animation.
- Product interaction evidence: the unchanged product components retain prior verification for citation popover/drawer navigation, initiation Escape, focus trap, and focus return.
- Navigation and sharing: removed routes return 404 through the shared error page. Root canonical metadata points to `https://reintersect.com/`; the 1200 × 630 sharing image is served successfully and referenced by Open Graph metadata.
- Live waitlist delivery: not established by focused tests.
- Promotion and sharing image: Type is selected and promoted; `static/homepage-og.png` is complete.
