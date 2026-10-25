# Scene engine

The engine plays one homepage scene: a replica canvas inside a camera, a cursor, the dither field above
the frame and the playback controls. A scene builder writes a timeline (time to state) and a
canvas (state to markup). The engine owns everything else.

| File | Owns |
| --- | --- |
| `SceneDemo.svelte` | The figure: dither field, frame, camera, cursor, control row, narration. |
| `SceneCamera.svelte` | Framing, measurement, the SSR fit, the visible region and the find position. |
| `SceneControls.svelte` | Pause/Play, Replay and the beat dots, with `landing_demo_controlled`. |
| `scene-player.svelte.ts` | Playback state, the coordinator handshake and `landing_scene_reached`. |
| `timeline.ts` | Everything a timeline author needs: steps, the clock, easings, the cue helpers. |
| `camera.ts` | Pure camera geometry. |
| `coordinator.ts`, `visibility.ts`, `playback.ts` | One scene at a time, the visibility rules, the elapsed clock. |
| `StoryCursor.svelte`, `cursor-target.ts` | The cursor and the shared `data-demo` resolver. |
| `scene.css` | Figure, frame, camera and control row styles. |

## A scene in three files

- `timeline.ts`: steps plus a `state(clock)` function, built with `buildSceneTimeline`.
- `<Name>Canvas.svelte`: renders the replica from `SceneCanvasProps<State>`. A pure function of its props.
- `<Name>Section.svelte`: heading, line, `SceneDemo` and the narration.

## Minimal timeline

```ts
import type { SceneStep } from "$lib/components/scenes/engine/types";
import { TARGETS } from "$lib/components/replica/targets";
import { buildSceneTimeline, enterEase } from "$lib/components/scenes/engine/timeline";

const STEPS = [
  {
    id: "question",
    durationMs: 400,
    readHoldMs: 1200,
    camera: { target: TARGETS.message("k-question"), zoom: 1.6 },
    dither: { order: 0 },
  },
  {
    id: "hint",
    durationMs: 300,
    readHoldMs: 1400,
    camera: { target: TARGETS.hint, zoom: 1.6 },
    dither: { order: 1, find: { target: TARGETS.hintSource, strength: 1 } },
  },
  {
    id: "source",
    durationMs: 240,
    readHoldMs: 2000,
    click: TARGETS.hintSource,
    camera: { target: TARGETS.message("d-funnel"), zoom: 1.6 },
  },
] as const satisfies readonly SceneStep[];

export const KNOWS_TIMELINE = buildSceneTimeline({
  id: "knows",
  steps: STEPS,
  state: (clock) => ({
    question: clock.progress("question", enterEase),
    hint: clock.progress("hint", enterEase),
    tag: clock.span("question", { delayMs: 1200, durationMs: 280 }),
    circle: clock.reached("source") ? "data" : "product",
  }),
});
```

Declare the steps `as const satisfies readonly SceneStep[]` (or inline them) so the step ids type the
clock: `clock.progress("hint")` compiles, `clock.progress("hnit")` does not.

`frameAt` runs on every animation frame. Keep `state` cheap: no sorting, no fixture lookups by search,
no new arrays you can hoist to module scope.

## Step timing

Steps run back to back. Each step has three phases:

1. **Entrance**, from `at` for `durationMs`. This is what `clock.progress(id)` measures.
2. **Camera travel**, only when the step has `camera`. It starts when the entrance ends (`enteredAt`) and
   lasts `CAMERA_TRAVEL_MS` (600ms).
3. **Reading hold**, from `readAt` for `readHoldMs`. The next step starts at `end`.

A camera move with no entrance (`durationMs: 0`) travels first, so the next step's content enters on a
settled frame. Put `camera` on the same step as the content when the camera should follow the content in.

The clock passed to `state` and `dither`:

| Member | Returns |
| --- | --- |
| `elapsedMs` | Scene time, clamped to `0..durationMs`. |
| `progress(id, easing?)` | Entrance progress 0 to 1 (linear unless you pass an easing). |
| `span(id, { delayMs?, durationMs, easing? })` | Progress of any window measured from the step's `at`. Use it for a tag that resolves 1.2 s after its message, a flash, a crossfade. |
| `since(id)` | Milliseconds since the step's `at`, 0 before it. Use it for streaming text and shimmer phases. |
| `reached(id)` | Whether the step has started. Use it for discrete switches. |
| `cue(id)` | The computed `{ at, enteredAt, readAt, end }` for custom math. |

Easings: `linear`, `cubicOut`, `cubicInOut`, `cameraEase` (0.77, 0, 0.175, 1), `enterEase` (0.23, 1,
0.32, 1), `streamEase` (0.42, 0, 1, 1, the word fade) and `cubicBezier({ x1, y1, x2, y2 })`.

## Camera targets

- `camera: { target, zoom }` frames the element whose `data-demo` equals `target`. Use `TARGETS` from
  `$lib/components/replica/targets`. `target: null` returns to the overview. `zoom` defaults to 1.
- The frame's `camera.progress` is linear. `SceneCamera` applies `cameraEase`; never ease it yourself.
- The camera is anchored, not centred. At the new scale the target keeps its place on screen, then the
  camera moves the least it can to show the whole target inside a 24px margin (16px compact), and never
  past the canvas edges. A visible target at the same zoom does not move the camera at all.
- Zoom multiplies the fit scale and is capped so the target fits with its margin. A target taller than
  the frame shows its top.
- `align: "start"` pins the target's left edge `margin` frame pixels from the frame's left edge (default
  24, 0 allowed) at `fit × zoom`, without the fit cap, then clamps to the canvas. Use it to frame a
  column cleanly, for example `{ target: TARGETS.main, zoom: 1.3, align: "start", margin: 0 }` puts the
  main column flush with the frame and keeps the sidebar fully out. Cues without `align` behave as above.
- `compactTarget` replaces `target` on phones only, for a beat whose desktop anchor (such as the main
  column) would leave the phone camera on the wrong row.
- On phones the canvas is as tall as its content, so a new message grows it before the camera can
  re-measure. A plan whose target sits in the lower half of the canvas is anchored to its bottom: the
  transform is written as `calc(<frame height> - 100% + <offset>)`, so growth above the target never
  pushes it down, even for the frame before the re-plan. Upper-half targets keep the top anchor.
  A bottom-anchored plan also travels in bottom offsets (`fromEnd` to `toEnd`), so content arriving
  mid-move doesn't dip the frame, and when its target disappears (the agent thread closing) the
  camera holds the current offset with the same anchor instead of falling back to the top. When the
  canvas grows under a bottom-anchored plan, the re-plan frames from its own destination with the
  bottom held, not from where the cue started, and keeps the bottom anchor. A target still in view
  then stays put, so a reply arriving below it pushes the chat up the way the app does instead of
  the camera dragging it back down.
- A phone plan measures the canvas height from the DOM at plan time, the same moment it measures the
  target, because the bound `offsetHeight` lags a frame behind layout. Planning against the stale
  height put the hero's first plan thousands of pixels off, so the frame opened empty and slid down.
- Before its first plan, and before hydration, a phone camera sits bottom-anchored with no offset:
  the canvas bottom on the frame bottom, which is where every scene that opens on the composer
  lands. Before hydration `scene.css` does this with `bottom: 0` and a fallback
  `--scene-viewport-height` equal to the frame height, so the server render, the hydrated frame and
  the first plan agree to within a few pixels.
- `compactOnly` makes a cue move the phone camera alone: desktop keeps the previous shared cue (its key,
  framing and progress), so a phone-only drawer such as the decision's sources can come into frame
  without re-framing the desktop shot. `cameraAt` returns the shared cue with the phone cue under
  `compact`, and `SceneCamera` follows `compact` only in the compact layout.
- The frame fades its top 24px whenever the camera has moved down (any layout), and its bottom 24px when
  a desktop cue zooms above 1, so a row cut by the frame edge fades out.
- **Desktop:** the native canvas is 1280 × 820 with the 288px sidebar, and the frame keeps that aspect.
  The overview fits the canvas to the frame width. Scenes frame their moment at 1.4 to 1.8.
- **Compact** (frame narrower than 600px): the canvas renders at the frame's width, zoom is ignored and
  the camera moves along Y only. The overview is the top of the canvas. Give each beat a target even
  when desktop does not need a move: at `zoom: 1` a visible target leaves desktop still while compact
  pans to it.
- The target is measured once when its travel starts, retried each frame while it is missing, and again
  on resize or when the compact canvas grows. If a target's layout keeps changing after its travel
  starts, add another camera step once it settles.
- Several elements may share a `data-demo` value; the one with the highest inline opacity wins, so
  crossfades should drive inline `opacity`.
- Before a scene first plays, and after its offscreen reset, the canvas shows its first frame with the
  first frame's camera, so starting playback never jumps. A cut (Replay, a beat dot) snaps to the
  current framing with no travel. Under reduced motion every cue snaps.

## The cursor

- `click: target` presses at the step's `at`. The cursor approaches over `CURSOR_APPROACH_MS` (450ms)
  during the previous hold, presses over 160ms, and fades 240ms after the press. It stays where it
  clicked while the content or the camera moves beneath it.
- `hover: target` follows the target through the step with no press and fades when the step's hold
  ends. Use it for the tag preview, the Why popover and the reference hover card.
- One pointer per step; `click` wins over `hover`.
- The cursor is drawn in frame space, so it never scales with the camera. Reduced motion hides it.

## Dither cues

- `dither: { order?, find? }` on a step changes the field from that step's `at`. Values are sticky until
  a later step changes them and settle over `DITHER_SETTLE_MS` (900ms) with `cubicOut`.
- Before any dither step the field is `{ order: 1, find: null }`, the preset's ordered screen.
- `order: 0` is the noise, 1 is the ordered screen.
- `find: { target, strength }` lights the find patch above that target. The engine measures the target,
  projects its centre through the camera onto the field's box and passes `find.x`, so the patch follows
  the camera when it pans. A new target fades in; `find: null` fades the old one out.
- For a continuous curve (the hero's order rising as tags resolve) pass `dither: (clock, cue) => DitherCue` to
  `buildSceneTimeline`. `cue` is the step value, so you can keep its `find`.
- The field animates only while its scene plays and is suspended otherwise, so one field moves at a time.

## Beats

- A step is a beat dot when `beat: true`, or by default when it has a `readHoldMs`. Set `beat: false` to
  hide a held step from the dots.
- A beat's `at` is the step's `at`, moved 450ms earlier when it has a pointer so a seek shows the
  approach. Its `settledAt` is the step's `readAt`.
- Under reduced motion the dots step through `settledAt` frames, and the last dot shows the finished
  frame.

## SceneDemo

```svelte
<SceneDemo
  timeline={KNOWS_TIMELINE}
  {coordinator}
  preset="knows"
  avoid=".knows-copy"
  label={SCENE_LABELS.knows}
  narration={SCENE_COPY.knows.narration}
>
  {#snippet canvas({ state, compact, active, elapsedMs })}
    <KnowsCanvas {state} {compact} {active} {elapsedMs} />
  {/snippet}
</SceneDemo>
```

| Prop | Meaning |
| --- | --- |
| `timeline` | The `SceneTimeline<State>`. |
| `coordinator` | The page's single `createSceneCoordinator()` instance, or `undefined` (controls still work). |
| `canvas` | Snippet rendering the replica from `{ state, compact, active, elapsedMs }`. |
| `preset` | Dither preset: `hero`, `knows`, `waiting`, `decision`, `agent` or `remembers`. |
| `avoid` | Selector for the text blocks the light must stay away from, inside the scene's `section`. |
| `label` | `SCENE_LABELS.<id>`; it names Replay ("Replay the spreadsheet demo"). |
| `narration` | The screen-reader description, rendered as an `sr-only` figcaption. |
| `minVisibility` | Share of the frame that must be visible to start and keep playing; 0.5 by default. |
| `onFinished` | Called when playback reaches the end. |

Canvas rules:

- The canvas is a pure function of its props: no timers, no `requestAnimationFrame`, no Svelte or CSS
  animation that runs on its own. Derive shimmer phases from `elapsedMs`. The run card's beam is the
  one exception: it is the dashboard's own `BorderBeam`, which breathes on its own clock, so the
  timeline only turns it on and scales its strength.
- On desktop the canvas root fills the 1280 × 820 camera node (`width: 100%; height: 100%`). On compact
  it is `width: 100%` with its natural height, at least the frame's height.
- The server renders the canvas twice (desktop and compact, chosen by a container query before
  hydration); the client renders only the one it needs. Keep the canvas SSR-safe.
- The engine sets `inert`, `aria-hidden` and `data-nosnippet` on the frame. Add no tabbable elements.

## Playback

- The coordinator plays one scene at a time. A scene starts once 50% of its frame has been visible for
  200ms (or its `minVisibility`; the hero uses 30% so it plays on load on short laptops), pauses below
  that, and resets to its first, unplayed frame once it has been fully offscreen for 8 s, while it is
  still out of view.
- It plays once and holds its final frame. Hidden documents pause it.
- Pause is sticky until Play. Play on a finished scene replays it. Replay and the beat dots claim
  playback straight away, skipping the dwell and outranking a more visible neighbour; a dot keeps a
  manual pause.
- Replay and a dot cut to their frame with a 160ms opacity dip on the frame. The first start has no
  cut: the frame is already on its first frame.
- Reduced motion shows the finished frame, hides Pause/Play and the cursor, and turns the dots into a
  stepper. Replay goes to the first step.
- `landing_scene_reached` fires the first time a scene becomes eligible (or its controls are used first);
  every control fires `landing_demo_controlled`.

## Page wiring and hooks

- Create the coordinator in the page's `onMount` with `createSceneCoordinator()` from
  `$lib/components/scenes/engine/coordinator`,
  pass it to every `SceneDemo`, and call `destroy()` on unmount.
- Call `lockSmallViewport()` from `$lib/components/homepage/small-viewport` in the same `onMount`,
  and call the function it returns on unmount. Phone frames are `min(70svh, 600px)` and the hero's
  padding and gap use `svh` too, but third-party iOS browsers such as Brave resize `svh` as their
  toolbars slide, so everything above the reader grew or shrank and the page shifted under them (56px
  per phone frame for an 80px toolbar). The lock writes `1svh` in pixels to `--locked-svh`, which those
  rules multiply instead of `svh`, and measures it again only when the width changes.
- Tune the light per section on `.scene-demo-field`: `--dither-bleed-top`, `--dither-bleed-x` and
  `--dither-gap`. Any `avoid` block that sits fully above the frame clears the whole field above its
  bottom edge, so the light only lives between the copy and the frame.
- QA hooks: `data-scene-demo`, `data-playback`, `data-elapsed-ms`, `data-duration-ms` and `data-compact`
  on the figure; `data-camera-target` and `data-camera-ready` on the camera; `data-scene-control` and
  `data-beat` on the controls.
