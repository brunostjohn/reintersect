# Landing demonstration motion

All fixtures, presentation, and playback live in `apps/landing`. The dashboard remains the visual
reference. Automatic playback emits no product-outcome analytics; the deliberate Replay control
captures `landing_chapter_replayed` with its `chapter_id`, and waitlist capture keeps its existing
ownership.

## Framing and attention

Keep visible controls and content in place. `ProductPane` moves only enough to reveal a clipped
target and preserves the beginning of a target taller than its viewport. The agent transcript owns
its scroll region; the prompt stays at the bottom. Its postcard enters once, then only its status
words change. Every post-view execution card sits beneath the dashboard’s open Agents header,
including the hero, source visits, and Build chapter. The single fictional run does not show a count;
this decorative group keeps its open state and does not add an interactive product control.

`ChapterFraming` reads the same frame as the product scene. It measures a target after the pane has
settled, captures the camera destination, and interpolates transforms without changing canvas layout
height. Camera travel takes 400ms with `cubic-bezier(0.77, 0, 0.175, 1)`, and pane travel 300ms on
that same curve for hops up to 360px, switching past that reach to CSS `ease` over
`distance / STRETCHED_PANE_SPEED_PX_PER_MS`, capped at 700ms. A pane leads a click by 450ms.
Processing steps without a new focus target retain the previous camera until the next target is
ready. This keeps phase changes and dialog closure from snapping back to the workspace overview.

While a Decision card's footprint is still changing, the conversation reserves it rather than
reflowing around it. `decisionInsertionProgress` reports that state: 0 is absent, 1 is settled in
flow, and anything between takes the slot out of flow, pads the conversation flow by the slot's
measured height, and translates everything below the card by that same height. The pixels match a
reflow, but no layout box moves, so the pane's anchors keep their settled positions and the card's
growth contributes no layout shift. Decide uses it from the Resolve press until the published card
has finished revealing its action items. Its pane therefore reaches the Resolve control once, holds
through the run card's entrance, and then settles onto the card, instead of following the button
down as the card pushes it and climbing back afterwards.

Arriving messages, replies, activity, and Decision cards use their own entrances to attract attention.
Do not spotlight them. Four targets take the camera zoom: the quoted source passage
(`source-quote`), the updated clause (`updated-clause`), the GitHub credit (`github-credit`),
which frames the commit authors and the generated-by footer together, and the citation hover card
(`citation-popover`). Dimming is declared per step rather than inferred from the target, and only
two steps take it: Discuss's source quote and Build's GitHub credit. Remember frames the quote and
the changed clause without dimming, and the changed clause instead carries the app's own permalink
ring: a 2px inset ring in `#a48bfa` that pulses once over 5s. `product/permalink-ring.ts` drives its
alpha from elapsed time with a constant spread, so the ring is scene state rather than a component
animation. Over the ring's final 400ms the clause's muted surface and its padding collapse with
`cubic-out`, so the new point settles in line with the other context points instead of sitting in a
card of its own. Sam's clarification reply, the reply the update is based on, takes that same ring as it
lands, alongside the dashboard's “New” badge, which fades over 1.5s with `cubicIn` once the reply's
reading hold has passed and it counts as read.

Spotlights have 12px breathing room and a 12px radius. Surrounding content dims by 38%, or 46% on
GitHub. Additional zoom is capped at 1.10 on desktop and 1.04 on compact layouts, at 1.25 and 1.10
for the pull request card, and at 1.80 and 1.35 for the GitHub commit credit, and is reduced when
the target would clip. The mask enters over
160ms and leaves over 120ms with `cubic-bezier(0.23, 1, 0.32, 1)`. Only spotlighted targets pay
that cost; every other focus target moves the camera alone. Geometry changes while the mask is
hidden. The GitHub credit is the one framed target whose framing box excludes the fixed chrome bar, and its pane
position centres the commit row (`paneCentred`), so the zoom lands on the avatar stack instead of the
whole page.

## Spacing and source visits

Composer title, body, mentions, file border, code border, and similar-result row share a common
outer edge. Compact content has one 16px gutter. Keep 16px between title and body and 12px between
rich blocks; card padding belongs inside each border. The initial composer does not reserve space
for a hidden suggestion. It grows as the related result appears.

The Agents group under the post enters through the same grid-rows shell the agent thread uses, so the
run card's height grows over its reveal instead of pushing the post actions down in one frame. The conversation pane stays mounted, at opacity 0, while a source visit or the composer is open, so its
scroll offset survives the visit and the return never re-scrolls; a pane whose target anchor has not
been measured yet holds its travel clock until it has. The related-conversation visit shows a fixed “Back to draft” control and a “Related conversation”
label. The citation visit shows “Back to Decision” and “Cited conversation”. The engineering citation
quotes Sam's Tuesday post “Where new workspaces drop off” verbatim, and returns to the previous
Decision context. The Back control fades with the source layer over a 6px rise and keeps its 42px
band reserved, so returning to the draft never shifts the post beneath it, and the source document
keeps its scroll position through the crossfade.

## Reading and playback

`chapter-state.ts` owns the shared scene defaults. The cue table owns content entrance, pane
settling, camera movement, and settled reading time.
Cursor approach takes 450ms and overlaps the last 450ms of the previous reading hold, so preparation
costs no time of its own. The cursor presses to 88% over 160ms, waits 240ms, and fades over 180ms.
Native entrances retain 180ms for related content; 200ms for messages, panes, and assistant blocks;
280ms for publication; 300ms for activity rows; and
360ms for status-word changes. Every entrance pairs its fade with a 6px rise, or 12px for reply and
Decision cards. Processing steps stagger 60ms and Decision action rows 40ms, both settling inside
their own reveal. A dismissed overlay, the Decision menu or the citation hover card, leaves over
180ms with the cursor. The typing indicator leaves over 180ms before the first reply arrives so the
reply's pane travel measures a settled document.

Reading holds follow roughly 300ms plus 150ms per word, capped at 4s.

| Chapter | Total | Settled reading holds |
| --- | --- | --- |
| Discuss | 24.58s | Draft 1.8s; related result 1.6s; source 2.4s; restored draft 1s; posted conversation 0.8s; replies 2.8/2.5/2.7/2.7s. |
| Decide | 7.72s | Processing entrance 0.24s, gathering 0.7s, extracting 0.6s, composing 0.7s; the published Decision, whose action items expand 0.28s after it lands, 4s. |
| Remember | 22.10s | Context 2.6s; hover card 2.3s; source 2.4s; return 0.5s; clarification 2.7s; menu 0.5s; updating 0.5/0.4/0.5s; changed clause 2.6s plus a 1.7s ring settle. The return from Sam's reply to the Decision menu leads the cue by 700ms, the longest travel `paneTravelDurationMs` can ask for, so the menu opens over a settled document at every width. The changed clause opens its own `0fr` to `1fr` row over the 280ms publication reveal instead of appearing at full height. |
| Build | 27.35s | Starting 0.5s; reading 0.6s; the opening message streams 1.65s then holds 0.5s; file 0.6s; human messages Leo 1.4s, Sam 1.3s, then a 0.3s reaction hold; acknowledgement 1.1s after its final token; edit/test/command 0.3s each; terminal 0.7s; result 1s after its final token; CSV card 0.6s; PR card 0.5s with a lean-in; commit authors 4s; returned post 1s. Every reveal inside an assistant message opens its own `0fr` to `1fr` row, so each activity row, the terminal, the CSV card, and the PR card grow into place instead of appearing at full height. The GitHub layer opens straight into the commit framing: one camera move from the PR card to the commit authors with no stop at the whole page. |

New assistant text uses 50ms between word starts and a 500ms opacity fade per word with ease-in,
`cubic-bezier(0.42, 0, 1, 1)`, matching svelte-streamdown's own defaults. Word tokens are
inline-block with `pre-wrap`; whitespace tokens stay plain inline so the paragraph keeps its break
opportunities. All three assistant messages stream, and whitespace and final wrapping remain stable.
Historical messages are already settled when the thread opens. Terminal detail belongs to its
command; connectors appear only between visible activities.

One elapsed clock drives every reveal, word, cursor, shimmer, and count. The coordinator requires
at least 50% of the actual frame visible for a 200ms dwell before playing, and pauses immediately
below 50%. Eight continuous seconds completely outside the viewport marks a restart, applied on
return before eligibility. Short or interrupted absences preserve elapsed time. Completed chapters
hold while visible and follow the same absence rule. Hidden documents and feature panels suspend
playback without counting the overlay as offscreen geometry. Captions are assistive-only, and there
are no Pause or Resume controls. Reduced motion shows settled content without zoom, dimming,
animated cursors, or shimmer.

A 2px segmented beat rail sits 10px below each frame, 8px on phones, with one segment per reading
beat: 9 for Discuss, 2 for Decide, 7 for Remember, and 16 for Build. Each segment fills from the
chapter's own elapsed clock through `transform: scaleX` with no CSS transition. The rail is
decorative and `aria-hidden`; the figure caption remains the description. A finished chapter holds
its final frame and shows one Replay control in the frame's bottom-right corner, a 32px pill, 30px
on phones, entering over 200ms with a 4px rise. Activating it restarts that chapter immediately: it
bypasses the 200ms visibility dwell, outranks a more visible neighbour through the coordinator's
`replayIntent`, and moves focus to the figure. Reduced motion shows the rail complete and no Replay
control, because its presentation ignores elapsed time.

GitHub credit is illustrative landing data. The commit row carries the two-avatar stack for
Reintersect Agent and Maya Chen, and that stack with its commit message link is the whole credit;
the replica carries no written co-author or generated-by line. One credit spotlight frames the
stack and the commit message together, and navigation returns from GitHub directly to the post.

## Feature panels

`feature-motion.ts` animates the `.feature-panel` element and the backdrop, and nothing else. The
source card is never hidden, cloned, or clipped, and the module writes no style to it. At 768px and
wider, pointer activation fades the panel from 0 to 1 and scales it from 0.96 to 1 over 200ms with
`cubic-bezier(0.23, 1, 0.32, 1)`. Its transform origin is the source card's centre clamped into the
panel box, and it starts at most 24px along the straight line toward that centre. Closing reverses
to scale 0.97 over 150ms. The backdrop fades in over 160ms and out over 140ms.

Below 768px the whole panel slides from `translateY(100%)` over 280ms and leaves over 240ms with
`cubic-bezier(0.32, 0.72, 0, 1)`; the card stays visible beneath the backdrop. Keyboard activation
changes opacity alone over 120ms in both directions. Reduced motion changes opacity alone, 160ms in
and 140ms out. The mode is resolved again at close, so a breakpoint change between opening and
closing exits with the current layout's own motion.

Entry animations hold no fill, so a cancelled entry rests at the panel's stylesheet state. A close
during opening samples the panel's current opacity and transform and continues from them. Every
animation is awaited with `Promise.allSettled` behind a deadline of its duration plus 250ms, so a
cancelled animation, a hidden tab, or a stalled animation start still finishes the close. Unmount
cancels remaining animations and leaves no inline style on the card or the document body. The
browser captures `landing_feature_opened` once after the entry animation settles without a close
request; early dismissal captures nothing.

Escape, the backdrop, the close control, and the dialog primitive's own open change all route into
one close request; the first request wins and later ones are ignored, so a second dismissal during
the exit cannot strand the panel. The request always completes: the panel unmounts, focus returns to
the source card without scrolling from one restoration point after the focus trap is torn down, the
scroll lock is released, and coordinator suspension ends. The shared Dialog primitive owns focus
trapping, scroll locking, naming, Escape, and outside dismissal. Cards carry press feedback of their
own: `:active` scales to 0.98 over 120ms with the same ease-out curve, for pointer and touch alike,
and reduced motion collapses it. Fine-pointer hover softly highlights the card surface and border
around the pointer; the card stays stationary and keeps its dimensions, touch retains the resting
surface, and reduced motion removes the hover fade duration.

## Mobile feature rows

Below 768px, the native horizontal rows reach both viewport edges while the first card keeps the
page inset. Visible rows advance every six seconds through the remaining cards, then stop. No
visible playback controls accompany the cards. Keyboard focus, pointer interaction, hidden
documents, open panels, and reduced motion suspend automatic progression; transient pointer
interaction ends on pointer release or cancellation. Native snapping keeps the card inset stable.

## Closing sculpture

`ClosingSculpture.svelte` renders the exact mark from `closing-sculpture/geometry.ts`: ten distinct
dots from eleven source SVG paths, with the duplicate omitted. The resting centers and silhouette
are shared by the server-rendered metallic SVG and the dimensional scene. Rounded graphite faces,
broad silver highlights, and a local violet rim sit directly on the continuous dark page ground.

`closing-sculpture/index.ts` imports the Three.js scene within 600px of the viewport. Reduced
motion never imports it. Initialization failure or context loss disposes graphics and restores the
static mark. An already-visible mark receives its settled scene through a 160ms opacity crossfade;
it does not jump back to the start of an assembly after a late import. When prepared offscreen,
its single 1.6-second assembly begins on visibility, with 24ms staggering and cubic-out separation.

The fixed orthographic camera frames the complete mark. Fine mouse movement repels nearby pebbles,
lifts them slightly, and presses each face so the edge nearest the pointer dips away from the
viewer while the far edge rises, like pressure at that edge. The tilt is zero under a centred
pointer, peaks near 10 degrees at a pebble's rim, and fades with the same local influence over
132 scene units. A restrained violet light response accompanies the pointer. Scroll impulses give
each pebble a slightly different vertical impulse and rotation, typically 4–6 degrees for an 80–120px gesture.
Spring dynamics return each transform exactly to its resting target. Rotation is bounded to 12 degrees
per axis and displacement to 28 scene units, with neighbor spacing constrained to preserve separation.
The scheduler stops once both springs and pointer response settle, including stationary hover.

`scroll-input.ts` observes native window scroll passively. Passive wheel and touch listeners on the
invitation supply an impulse only at a page boundary, where no window scroll delta is available.
They never prevent native scrolling. Focus inside the invitation suppresses new pointer and scroll
response. Offscreen artwork, hidden documents, and open feature panels cancel pending frames;
resumption clears the old timestamp so suspended time does not advance the motion.

The low-power renderer caps device-pixel ratio at 1.5 on desktop and matches the device up to 3
below 600px, where the stage is at most 320px wide, so the compact canvas stays within the desktop
pixel budget. Compact geometry is lighter. Lighting is generated locally with no external texture,
model, or image assets.
Unmount removes observers and listeners and disposes geometry, material, environment, and renderer.
The accessible heading, paragraph, and shared closing waitlist remain independent of the sculpture.
There is no decorative-motion event; `waitlist_joined` still follows confirmed signup with closing
attribution.

## Dithered light

`DitherField.svelte` mounts `dither/index.ts`, a WebGL2 controller that mirrors the sculpture's
gates. The program is created within 600px of the viewport and draws one frame immediately, so the
200ms crossfade never reveals an empty canvas. Frames run only while the field intersects the
viewport, the document is visible, no feature panel is open, and motion is allowed; draws are
throttled to one per 32ms and a frame's delta is clamped to 100ms, so paused time never advances
the drift. Reduced motion keeps the program and its single static frame, and resize redraws once
even while paused. A missing WebGL2 context, a major performance caveat, a compile failure, a
render throw, or `webglcontextlost` permanently restores the CSS dither stand-in. Chapter fields
start at 22% intensity and ease to full over roughly 420ms once the demo's elapsed time leaves
zero; reduced motion jumps instead. Each cell is two device pixels: the backing store holds one
fragment per cell and the canvas upscales with `image-rendering: pixelated`. The vertical radius
clamps to the field's top bleed, set per placement in CSS. On every measure (preparation, stage
resize, window resize, and once fonts are ready) the controller collects up to eight text blocks
matching the placement's `avoid` selector inside the nearest section, converts them to field
coordinates, and widens any block sitting above the frame to the full field width; the shader
feathers the light to zero within 48–56px of each block, so no dither sits beneath copy.

The stand-in is server-rendered by `DitherField.svelte` from `dither/standin.ts`: fifteen
absolutely positioned layers inside `.dither-field-fallback`, each a hard-stop elliptical
gradient (`56% × 120%` of the gap box for the deep ink, `56% × 180%` for the bright core) masked
by an 8×8 SVG Bayer tile that holds only the four cells added at that level, so layers never
overlap. Ring radii come from the shader's `(1 − smoothstep(r))^1.4` falloff with the gain and
mean breath folded in as a 0.75 scale; a unit test regenerates the tiles from the generator and
compares them with `dither.css`. Tiles are sized to 16 device pixels through a `min-resolution`
ladder, so cells stay two device pixels wide like the canvas. The stand-in occupies only the
text-free gap above the frame (`--dither-gap`), so it never needs the runtime text measurement.
Handover: `.dither-ready` fades the canvas in over 480ms with `cubic-bezier(0.23, 1, 0.32, 1)`
and the stand-in out over 360ms after a 120ms hold; losing the class (context loss) fades the
canvas out over 200ms and the stand-in back in over 420ms. `.dither-lit` raises a chapter
stand-in from its idle opacity to full over 420ms. Reduced motion removes every transition, and
print or forced-colors hides the whole field.

## Dithered image and testimonial reveal

`dither/image-field.ts` mirrors the glow field's gates: the program is created within 600px of the
viewport (after `decode()` of an `image` source, or at once for a `flat` one), frames run only while the
stage intersects the viewport, the document is visible, no panel is open, and motion is allowed, draws
are throttled to one per 32ms with the delta clamped to 100ms, and a missing WebGL2 context, a failed
decode, a compile failure, a render throw, or `webglcontextlost` restores the PNG stand-in through
`onFallback`. The key light rests at the preset's `rest` fraction of the frame; with `light` motion and
a fine mouse pointer it follows the pointer over the portrait's parent with the footer wordmark's
`smoothTowards` easing and eases back to rest on leave; touch and coarse pointers never move it.
`static` motion draws once on preparation and on resize and never schedules a frame. Reduced motion
holds one frame and snaps the light without frames. `TestimonialPortrait.svelte` fades the stand-in out
over 360ms after a 120ms hold once the field reports ready, while `DitherImage.svelte` fades the canvas
in over 480ms.

The server renders the section with `data-reveal="armed"` (so the phrase sits grey); `testimonial/reveal.ts`
only settles it once the portrait's centre has crossed the middle of the viewport (the frame observed
against a root shrunk to the top half, `rootMargin: 0px 0px -50% 0px`, threshold 0.5) and the payoff
line is on screen at all (threshold 0 on the `strong`), so desktop fires with Konstantin mid-screen and
phones, where the line sits below the portrait, wait for it to appear. The sweep is a registered `--proof-sweep` custom
property driving a `background-clip: text` gradient from -16% to 118% over 1400ms with
`cubic-bezier(0.4, 0, 0.2, 1)` after a 240ms delay, with a `#ffffff` head 2% behind the edge so the
pass reads as a marker stroke; the resting states are solid grey and solid white. Without JavaScript
or `background-clip: text` the phrase is white; reduced motion observes nothing and keeps it white.

Validation 2026-09-10 (headless Chromium, SwiftShader, `deviceScaleFactor` 2, dev stack): at 1440px the
group spans 232-1208px, the portrait is 300px, the quote column 620px, `--proof-sweep` read -12%, 57.6%,
101.4%, 112% at roughly 150ms, 750ms, 1050ms, 1450ms after arrival, `dither-ready` appeared and the
stand-in opacity went 1 -> 0.53 -> 0, no page errors, no horizontal overflow; at 390px the stack is
portrait, quote, signature with the portrait at 200px. A `static` DitherImage rendered one frame. Not
exercised: a physical GPU, Safari, and the sweep under Firefox without `@property` support (it jumps).

## Validation

Before the feature-bento change, the 2026-09-10 polish pass passed the landing package's `test`, `check`, and `build` scripts:
67 tests across 13 files, no Svelte diagnostics, and a successful production build. The build
retains existing Tailwind configuration and optional adapter-dependency warnings.

An independent Chromium audit checked 246 settled reading frames across 320, 390, 430, 768,
1024, and 1440px. Reading targets remained visible without page overflow; the composer and agent
status card stayed in place; all 30 sampled cursor presses at 390 and 1440px hit their controls.
All four chapters retained their final state at two and twelve seconds after completion.
Separate uninterrupted recordings completed all four chapters at normal speed at 390 and 1440px,
with no page errors.

That earlier pass at 320, 390, and 1440px confirmed stable SSR-to-hydrated frame geometry, one active chapter,
offscreen pause, persistent manual pause, Replay reset, and settled reduced-motion content.
The document-visibility pause/resume handler was verified with a simulated visibility event;
native background-tab behavior, Safari, and physical devices were not tested.

## Feature motion review (2026-09-10)

| Before | After | Why |
| --- | --- | --- |
| Expanded copy appeared while the shell was still travelling; the close control lingered alone. | `FeaturePanel.svelte` groups the title, summary, explanation, artwork, and close control; `feature-motion.ts` reveals them in the final 120ms and removes them in the first 80ms of closing. | Content enters and leaves with its panel. |
| Compact copy disappeared immediately and returned abruptly; artwork stretched between unrelated aspect ratios. | `feature-morph-layers.ts` preserves the compact artwork aspect ratio and computed typography, padding, gaps, and radii. A separate compact copy layer follows the artwork. | The original card remains recognizable without stretching its text. |
| The illustration covered the resting outline; desktop return travel had no border. | `feature-bento.css` puts the card edge above its illustration. `feature-panel.css` and `feature-motion.ts` keep a matching perimeter above the moving artwork. | The outline stays continuous through the full transition. |
| Mobile reused the card morph. | Below 768px the complete panel slides from the bottom in 280ms and exits in 240ms; the source remains visible. | A standard drawer gives the narrow layout a coherent entrance and exit. |

**Verdict: Approve.** Normal and four-times-slowed Chromium recordings were inspected for desktop
and phone. The perimeter stayed at opacity 1 and matched the surface rectangle in every sampled
closing frame. Keyboard activation is immediate; reduced motion fades without travel. Early
backdrop dismissal, Escape, focus restoration, breakpoint resize, and cleanup completed correctly.
This review describes the desktop morph that the rewrite below replaced.

## Feature motion rewrite (2026-09-10)

| Before | After | Why |
| --- | --- | --- |
| The entrance used the ease-in-out `cubic-bezier(0.77, 0, 0.175, 1)`. | Entry and exit use `cubic-bezier(0.23, 1, 0.32, 1)`. | Entrances start fast. |
| The source card was hidden with an inline opacity of 0 and restored only when every close animation had finished. | The card is never hidden and the module writes no style to it. | Nothing can be left blank. |
| Six animations ran across five elements and two cloned layers. | One panel animation and one backdrop fade. | Nothing to desync or stall. |
| Content faded out in the first 80ms while the empty surface shrank for 160ms and the copy clone faded in late. | The panel and its content leave together over 150ms. | No empty rectangle, no late text. |
| The close bailed out when any animation was cancelled. | `Promise.allSettled` behind a duration deadline, and the first close request wins. | A dismissal always finishes. |
| Focus was restored while the focus trap was still armed. | One restoration point after teardown. | Focus lands on the card once. |
| Cards had no press feedback. | `:active` scales to 0.98 over 120ms. | Feedback at the deliberate action. |

**Verdict: Approve.** Headless Chromium against the dev stack (2026-09-10) opened and closed all 25
cards by pointer and by keyboard at 1440x1000 and 390x844. Every close removed the dialog within
341ms on desktop and 323ms on the phone drawer (medians 252ms and 310ms by pointer, 212ms and 189ms
by keyboard), left no inline style on any card or on the document body, released the scroll lock,
returned focus to the source card, and captured exactly one `landing_feature_opened`. The
interruption matrix passed at both widths for the SDK and citations cards: backdrop clicks 0, 30,
100, 200, and 350ms after opening, the close control followed by a backdrop click 60ms later, Escape
40ms after opening, a double click, wheel input while open with the page held in place, and a
1440 to 700 to 1440px resize both while open and while closing. Every interrupted close finished
within 376ms and early dismissals captured nothing. A frame trace of one desktop open showed the
panel opacity rising monotonically from 0 to 0.99 by 163ms with scale 0.960 to 1.000 and no frame
where the surface moved without its content; the close reached opacity 0 by 124ms and the panel was
gone by 201ms. With reduced motion emulated, no keyframe carried a transform. The landing suite
passed 419 tests across 44 files, Svelte checking reported zero errors and warnings, the production
build succeeded, and Biome and the whitespace lint passed on the touched files. Unexercised: Safari,
Firefox, and physical touch devices.

## Initial 17-card validation

The final functional implementation passed `pnpm --filter @reintersect/landing test` (88 tests in
15 files), `check` (zero Svelte errors or warnings), and `build` (successful production output).
The later removal of the two navigation destinations was checked in the live desktop and phone
page and with Svelte and formatting validation. Biome passes with the existing console warning,
two motion complexity warnings, and informational diagnostics from the repository's malformed
custom-plugin severity; those lint configuration files were not changed. The production build
retains its existing Tailwind and optional adapter-dependency warnings.

All 17 feature panels opened and closed at 320, 390, 768, and 1440px, with focus restored to the
source and no page overflow. Card summaries do not overlap their expand affordance. Desktop
chapter bottoms align, Decide remains below its demonstration, and hover preserves card geometry.
Mobile card rows reach both viewport edges and retain their first-card inset. Automatic progression,
last-card stop, keyboard-focus pause, offscreen pause, and reduced motion were verified. There are
no visible card playback controls. Native horizontal wheel scrolling and snapping passed; direct
touch dragging did not produce a swipe in the test tool, and physical touch devices were not tested.

At 390 and 1440px, every chapter played alone, paused offscreen, resumed its elapsed time after a
short absence, and reset to zero on returning after 8.25 seconds fully away. Opening a feature panel
held the visible demonstration's elapsed time constant. A browser spy observed exactly one
`landing_feature_opened` after a completed opening and none for early dismissal; this verifies the
capture boundary, not remote analytics delivery. The restored Agents group was visible above the
execution card in the running Build demonstration at both widths. Navigation removal has no new
analytics event because it removes access to unpublished destinations without introducing an action.

Saved captures and measurements for this local verification are under
`.playwright-mcp/modal-audit/verified/`; card design captures are under `.playwright-mcp/bento-repair/`.

## 25-card showcase and responsive layout validation

The expanded roster contains 25 cards. The 12 new or revised panels opened and closed at 320,
390, 768, 1024, and 1440px with matching titles, restored focus, and one feature-open capture per
completed opening. Tall SDK, rich-response, conversation-copy, and connected-tools details remain
scrollable with a reachable close button. The displayed SDK JSX was also rendered through the
actual public JSX implementation and produced the illustrated heading and paragraph.

The final layout pass checked all 25 compact cards at 320, 390, 600, 714, 768, 849, 850, 1024,
1100, 1101, 1279, 1280, 1440, and 1920px. There was no page overflow, artwork text outside its
stage, text below 12px, or summary overlap with the expand affordance. At 1100px and below,
all four chapters place their cards after the demo in document and visual order. Scrolling rows
show one, two, or three complete cards at the documented breakpoints. Desktop demo and bento
bottoms remain aligned; the five Decision cards fit one row at 1280px and above.

Normal-motion recordings cover notifications, semantic search, cloud computer, SDK, and Decision
search at 390, 1024, 1280, and 1440px. All 20 openings and closes restored focus without remaining
clones or page errors. Desktop source and travelling title widths match, including the notification
anchor's width cap. Early Escape does not capture a completed opening. Phone panels retain the
bottom drawer; tablet panels retain the desktop morph. The desktop morph in this record was replaced
by the 2026-09-10 rewrite; its clone, perimeter, and clip observations no longer apply.

Chromium touch emulation at 390px moved the supporting rail from 0 to 346px and allowed vertical
page scrolling from 6485 to 6620px without opening a panel. Automatic progression also worked in
the user's 554px preview after its missing hot-reloaded rail stylesheet was refreshed. At 1024px,
a real 6.4-second hold advanced the row, another held it still under keyboard focus, and the final
three-card group stopped at the maximum scroll position of 1928px. Returning to the beginning
and waiting another 6.4 seconds did not restart the completed run. Physical devices were not tested.

The follow-up passed 88 tests in 15 files, Svelte checking with zero errors or warnings, touched-file
formatting, and the production build. The existing Tailwind and optional adapter-dependency build
warnings remain. Layout and decorative illustration changes add no new analytics outcome; the
existing feature-open event remains the authoritative discovery capture.

Captures, touch and motion evidence, and layout measurements for the follow-up are under
`.playwright-mcp/showcase-qa/`, including `layout-polish-final.json` and `layout-motion-check.json`.

The final rail alignment correction uses one illustration height per section instead of per feature.
All five scrolling rows have identical artwork/copy boundaries and total card heights within each row
at 320, 390, 554, 600, 768, 850, 1024, and 1100px; the desktop Decision boundary remains 212px.
This final CSS correction passed browser geometry and formatting validation after the build above.

Update drawer and docking polish was checked at 554px and 1440px using paused chapter animation
states. Heading, editor, and helper left edges match; compact actions share that same inset and
desktop actions align with the editor’s right edge. The fully visible banner and Decision share side
edges and overlap one border pixel, with zero top corner radius on the Decision. On completion,
the banner is transparent and the 12px corners return. The 390px drawer alignment was also
measured. Screenshots are `update-554-*` and `update-1440-*` under the same QA directory.
The final component changes passed Svelte checking, all 88 landing tests, formatting, and build.

## Closing invitation validation (2026-09-10)

The final landing suite passed all 123 tests across 17 files after correcting a test-harness mock
registration race. Svelte checking reported zero errors and warnings, targeted Biome validation
passed for 12 files, and the production build exited successfully. Existing optional adapter
warnings for `bun`, `pg-native`, and `cloudflare:sockets`, plus configuration, plugin, and chunk
warnings, remain outside this change. Independent source and interaction review found no material
issues.

Chromium layout checks at 1440, 1280, 1024, 613, 390, and 320px preserved the two-line heading,
complete mark, usable form, and no page overflow. Final captures cover 1440 × 1000, 390 × 844,
and 613 × 947. Resizing from 613px to 320px updated the canvas correctly. Reduced motion imported
zero scene modules; initialization failure and context loss retained the static mark and usable
form. Delayed graphics arrived in the settled state through the crossfade.

Desktop and phone emulation on the local Mac each recorded 193 motion frames over 1.6 seconds,
with a median interval of 8.3ms and p95 of 9.1ms. At rest and during stationary hover, a 500ms
sample recorded zero draws; pointer leave returned to the exact resting pixels. Focus suppression
and offscreen suspension also recorded zero frames. Native wheel input moved the page by -110px,
and Chromium touch input moved it by -90px; boundary gestures still moved the pebbles. These are
local Chromium measurements, not physical-phone or Safari performance evidence.

Mocked form checks covered pending disabled controls, recoverable errors preserving the email,
and retry success clearing the email and keeping controls disabled. The browser observed exactly
one `waitlist_joined` capture with closing attribution after success. This validates form behavior
and capture ownership, not live signup or email delivery.

Captures and interaction evidence are under `.playwright-mcp/cta-qa/`, including
`desktop-final.png`, `mobile-final.png`, and `current-613.png`.

## Pressure tilt validation (2026-09-10)

The pointer tilt now presses the rim nearest the pointer away from the viewer. The sculpture
suite passed 36 tests across 2 files, including a new dynamics test that pins the tilt direction
on both axes, a level centred pointer, and an 8 to 11 degree rim tilt. Svelte checking reported
zero errors and warnings, Biome passed for the closing-sculpture directory, and the whitespace
lint passed for the touched files. A headless Chromium run at 1440 × 1000 rendered the WebGL
scene, hovered the centre pebble at its centre and at its left, right, and bottom rims, and
captured each settled state. The centred hover stayed level, each rim hover tilted toward the
pointer with the reflection sweeping across the face, and the capture after pointer leave was
byte-identical to the resting capture. Physical devices and Safari were not tested.

## Stacked sculpture layout validation (2026-09-10)

The stacked stage is now width-driven and aspect-locked rather than a fixed-height strip, and it
is left-aligned to the copy with the frame bleed offset. Headless Chromium at 2x measured 320, 375,
390, 430, 600, 768, 1024, 1100, and 1440px: the mark spans 220 to 420px across the stacked tiers,
pebbles measure 38 to 73px instead of 32 to 45px, the leftmost pebble edge sits within 0 to 3.7px
of the heading's left edge, no width overflows horizontally, and no page errors were logged. A 3x
run at 390px rendered a 725 × 775 buffer for the 242 × 258 stage. The 1440px section capture is
byte-identical before and after the change. The sculpture suite passed 36 tests, Svelte checking
reported zero errors and warnings, and Biome and the whitespace lint passed for the touched files.
Captures, metrics, and the capture script are under `.playwright-mcp/closing-mobile-polish/`.
Physical devices and Safari were not tested.

## Pacing rework (2026-09-10)

Discuss ran 51.5s, Decide 22.9s, Remember 51.5s, and Build 69.0s, and about 65% of their sampled
frames repeated the frame before. They now run 23.78s, 7.72s, 24.36s on desktop and 24.44s
compact, and 25.10s.

The time came out of structure rather than off the reading holds. The cursor approach was a serial
step ahead of its own cue and now overlaps the last 450ms of the previous hold. The spotlight mask
charged its enter and exit to every focus target and now costs only the three spotlight targets.
The chapter lead-in fell from 1800ms to 500ms. Steps that spent a camera move on a zero-duration
reveal were given real content or folded into a neighbour, so Build no longer stops on a "Checking
the invitation" status word. Build's GitHub detour, which spotlighted the commit authors and the
generated-by footer separately and then walked back through the agent, became one 1.8s credit
spotlight that returns straight to the post.

`chapter-pacing.test.ts` guards the result. It pins per-chapter ceilings of 25s for Discuss and
Remember, 12s for Decide, and 26s for Build; a 4s ceiling on any single read hold; a floor of 130ms
per word over each fixture message's on-screen window; and a 4.2s ceiling on any repeated frame,
sampled every 20ms across desktop and compact.

Validation: 280 landing unit tests across 30 files pass, Svelte checking reports zero errors and
warnings, and the whitespace and Biome checks pass for the touched files. A headless Chromium run
against the local dev server at 1440 × 1000 and 390 × 844 played every chapter to completion at
normal speed, with the beat rail reporting 9, 2, 8, and 16 segments, the Replay control appearing
only on a finished chapter and restarting it immediately by pointer and by keyboard with focus on
the figure, and reduced motion showing a complete rail and no Replay control. Frame-by-frame
traces confirmed the cursor lands on its control at the press instant for the first click of
Decide and Build, then fades while the reflowing card moves beneath it. The page logged no errors
at 390; the one error at 1440 came from feature illustration files being rewritten in another
session at the time. Slow-motion feel checks of the overlapped cursor arrival, the Decision action
expansion, and the GitHub return crossfade were not performed; physical devices and Safari were not
tested.

## Story rewrite (2026-09-10)

The four chapters now carry the Fathom checklist story. Maya opens “Our onboarding checklist is too
long”, Sam's Tuesday post “Where new workspaces drop off” surfaces while she writes, Leo pushes
back, Sam posts the per-step numbers, and Maya calls it. The Decision is “Cut the checklist to three
steps”, and the agent removes the four steps, updates the tests, exports checklist-completion.csv,
and opens draft PR fathom/app #212. Maya Chen, Leo Park, and Sam Rivera keep their names, roles,
and ids. Their avatars are AI-generated portraits of people who do not exist, stored in
`src/lib/assets/demo/` and rendered through `product/PersonAvatar.svelte` with `<enhanced:img>`,
so no real person appears on the page. The Fathom workspace tile is a generated flat icon at
`src/lib/assets/demo/fathom-logo.png`, replacing the earlier two-letter placeholder.

Longer replies bought longer reading holds. Discuss now runs 24.68s with replies at 2.8, 2.5, 2.7,
and 2.7s. Remember runs 24.86s on desktop and 24.94s compact, with Context at 2.6s and Sam's
clarification at 2.7s. Decide is unchanged at 7.72s. Build runs 25.64s: Leo holds 1.6s, Sam drops to
1.3s, and a 300ms reaction cue follows Sam's message. That cue is not a beat, so the rail still
reports 9, 2, 8, and 16 segments.

Two surfaces changed shape. The Build terminal now shows the CSV export instead of a test run, and
its footer offers checklist-completion.csv. Under Leo's turn in the agent conversation, a reaction
chip carries a 🥳 with a count of 1 next to the add-reaction button, mirroring the dashboard's own
`ReactionChip.svelte` as `AgentMessageReactions.svelte` renders it, and it enters with the same
reveal treatment as its neighbours.

The settled hero and source states now set `statusProgress: 1`, so the completed run card shows its final line ("Opened a draft PR for the three-step checklist") instead of the outgoing one; before this the frozen states left the second-to-last status line visible. The agent-thread reaction row grows in through `grid-template-rows` driven by the `reaction` reveal, the same mechanism the Decision card uses for its action items, so nothing below it jumps.

## Build chapter fidelity pass (2026-09-10)

Streaming now copies svelte-streamdown's defaults rather than approximating them: 50ms between word
starts, a 500ms fade per word, and ease-in `cubic-bezier(0.42, 0, 1, 1)`, taken from
`Streamdown.svelte` (duration 500, `timingFunction: 'ease-in'`, `tokenize: 'word'`, the `sd-fade`
keyframes) and `AnimatedText.svelte`, which gives each word span `display: inline-block`,
`white-space: pre-wrap`, and `text-decoration: inherit`. Whitespace tokens keep plain inline display,
which the library does not do, because an inline-block space removes the line-break opportunity and
the paragraph stops wrapping. The opening message streams too, so all three assistant turns arrive
word by word: 1.65s for the opening, 1.35s each for the acknowledgement and the result. The activity
chain under an assistant message appears 200ms after its last word starts, so "Working…" never shows
beside text that is still streaming.

The diff counts on the newest activity row had lost their green and red. The cause was the shimmer
treatment: `.shimmer` sets `background-clip: text` with `-webkit-text-fill-color: transparent`, and
children inherit that fill, so any badge inside a shimmering label rendered in the gradient instead
of its own colour. Every activity row now mirrors `parts/PartActivity.svelte`, where the label is a
`Shimmer` span and the diff `suffix` is its sibling inside `flex min-w-0 items-baseline gap-1.5`.
The badges keep `FileChangeStep.svelte`'s treatment: monospace, 13px, tabular numerals, emerald for
additions and red for deletions, and the U+2212 minus sign.

After the result paragraph the run drops a CSV card, translated from
`agents/mdx/components/MdxFileDownload.svelte`: a 40px rounded-xl file tile on a `background/70`
ground, the label and `checklist-completion.csv · 4 KB` meta truncating in the middle column, and a
secondary Button at size `sm` with `rounded-xl`, which resolves to 36px tall, 12px inline padding,
14px medium text, and a 16px icon. The terminal footer now mirrors `parts/CommandActivity.svelte`:
a Download control pinned left with `mr-auto` and a `CommandStatusLine` reading "Succeeded" behind a
check icon, both zinc-400 at 11px, with the file name left to the card.

Build runs 25,750ms, unchanged from before this pass, because the holds paid for the new streaming
and the CSV card: reading 0.6s, opening 0.5s, file 0.6s, Leo 1.4s, acknowledgement 1.1s, terminal
0.7s, result 1s, the new CSV card 0.6s, PR 0.8s, attribution 1.3s, and the returned post 1s. The
card adds a beat, so the rail reports 9, 2, 8, and 17 segments. The reading floor now measures a
whole focus group rather than a single cue, so the opening message counts the read, repository, and
file rows it shares the `agent-activity` spotlight with.

## Discuss and Decide recorded polish (2026-09-11)

Recorded at 375x667, 430x932, 820x1180, and 1440x900 and joined against the timeline oracle.

Decide's Resolve beat used to cost a 618px conversation-pane round trip on iphone-small: 223px down
to bring the Resolve control into view, then 169px further down because the pane kept re-targeting
that control while the run card's height pushed it, then 227px back up to the card. The pane now
targets the Decision from the press with zero travel, so it holds while the card enters and settles
58px onto it. The card's entrance became a reserve-and-translate insertion, so the same pixels cost
no layout shift: the chapter's score fell from 0.0982 to 0.0035 on iphone-small, 0.0879 to 0.0105 on
iphone-big, 0.0630 to 0.0082 on desktop, and 0.0290 to 0.0028 on tablet, and the largest single-frame
pane step fell from 50.6px to 19.8px. Desktop beats, framing, and timings are unchanged.

The published Decision still moves the replies beneath it as it grows, roughly 25 to 42px a frame
over its 280ms swap and 300ms action reveal. That is the reveal itself and it stays.

Discuss's reply composer now opens and closes the typing row the way
`dashboard/src/lib/components/TypingIndicator.svelte` does, through a collapsing row with a 6px rise
rather than a display flip that added and removed 32px of height in one frame. The row's grid track,
opacity, and rise all follow `typingProgress`, which already rises over 200ms and leaves over 180ms
with `cubic-out`.
