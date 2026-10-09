import type { Viewport } from "#geometry/types.ts";
import type { MapFrame } from "#render/frame.ts";
import type { PanelBox, StoryCue } from "./types";
import { describe, expect, it } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { mapFit } from "#map/view.ts";
import { GROW_MS, INTRO_END_MS, REDUCED_INTRO_MS } from "#model/intro.ts";
import { toScene } from "#model/scene.ts";
import { RING_RADIUS } from "#render/map/ring.ts";
import { buildSegments } from "#story/segments.ts";
import { STORY_CUES } from "./storyCue";
import { StoryDirector } from "./storyDirector.svelte";

const scene = toScene(makePassportFixture(PASSPORT_FIXTURES.typical));

const segments = buildSegments(scene);

const DESKTOP: Viewport = { width: 1280, height: 800 };

const PANEL: PanelBox = { left: 56, top: 250, right: 436, bottom: 550 };

const FRAME_MS = 16;

const RING = RING_RADIUS * mapFit(DESKTOP);

const REST = { z: Math.min((402 - 150) / RING, (400 - 60) / RING), ox: 460 + 402 - 640 };

interface StepOptions {
  readonly dtMs?: number;
  readonly viewport?: Viewport;
  readonly panel?: PanelBox | null;
}

const storyCue = (index: number, elapsedMs: number): StoryCue => ({
  mode: "story",
  index,
  segment: segments[index],
  elapsedMs,
});

const directorWith = (reduced = false) => {
  const director = new StoryDirector({ scene, reducedMotion: () => reduced });
  const clock = { nowMs: 0 };

  const step = (
    cue: StoryCue,
    { dtMs = FRAME_MS, viewport = DESKTOP, panel = PANEL }: StepOptions = {},
  ) => {
    clock.nowMs += dtMs;

    return director.step({ nowMs: clock.nowMs, dtMs, viewport, cue, panel });
  };

  const hold = (cue: (sinceMs: number) => StoryCue, ms: number) =>
    Array.from({ length: Math.ceil(ms / FRAME_MS) }, (_, frame) =>
      step(cue((frame + 1) * FRAME_MS)),
    );

  return { director, step, hold };
};

const lastOf = (frames: readonly MapFrame[]) => {
  const frame = frames.at(-1);

  if (frame === undefined) throw new Error("no frames were stepped");

  return frame;
};

describe("time-lapse", () => {
  it("opens zoomed in beside the panel and settles at rest on the chapter clock", () => {
    const { director, step } = directorWith();
    const opening = step(storyCue(0, 0));

    expect(opening.view.z).toBeCloseTo(2.6, 6);
    expect(opening.look.offsetX).toBeCloseTo(REST.ox, 6);
    expect(opening.introMs).toBe(0);

    const delayed = step(storyCue(0, 250));
    const midway = step(storyCue(0, 250 + 2600));
    const paused = step(storyCue(0, 250 + 2600), { dtMs: 500 });

    expect(delayed.view.z).toBeCloseTo(2.6, 6);
    expect(midway.view.z).toBeLessThan(2.6);
    expect(midway.view.z).toBeGreaterThan(REST.z);
    expect(paused.view.z).toBe(midway.view.z);
    expect(paused.introMs).toBe(midway.introMs);

    const settled = step(storyCue(0, 250 + 5200));

    expect(settled.view.z).toBeCloseTo(REST.z, 6);
    expect(settled.introMs).toBe(250 + 5200);
    expect(director.settled).toBe(true);
  });

  it("puts the landed story time in state as nodes of yours land", () => {
    const { director, step } = directorWith();
    const { mine, landAtMs } = scene.world;
    const firstLanding = landAtMs[mine[0]] + GROW_MS;
    const landed = Array.from(mine).filter((node) => landAtMs[node] + GROW_MS <= firstLanding);

    expect(director.landedMs).toBe(scene.bearer.joinedAtMs);

    step(storyCue(0, firstLanding));

    expect(director.landedMs).toBe(scene.firstSeenMs[mine[landed.length - 1]]);

    step(storyCue(0, INTRO_END_MS));

    expect(director.landedMs).toBe(scene.endMs);

    step(storyCue(0, 0));

    expect(director.landedMs).toBe(scene.bearer.joinedAtMs);
  });

  it("zooms out with a negative zoom velocity and reports movement only while moving", () => {
    const { step } = directorWith();

    expect(step(storyCue(0, 0)).moved).toBe(true);
    expect(step(storyCue(0, 0)).moved).toBe(false);
    expect(step(storyCue(0, 2000)).zoomVelocity).toBeLessThan(0);
  });
});

describe("chapters", () => {
  it("frames the people between rest and 2.6 and fades their overlay in", () => {
    const { step, hold } = directorWith();

    step(storyCue(0, 4000));

    const frame = lastOf(hold((sinceMs) => storyCue(1, sinceMs), 1400));
    const [overlay] = frame.look.overlays;

    expect(frame.view.z).toBeGreaterThanOrEqual(REST.z);
    expect(frame.view.z).toBeLessThanOrEqual(2.6);
    expect(frame.look.offsetX).toBeCloseTo(REST.ox, 6);
    expect(frame.look.labelAlpha).toBe(0);
    expect(frame.look.faceNameAlpha).toBe(0);
    expect([...frame.look.ringEmphasis].every((value) => Math.abs(value - 0.3) < 1e-6)).toBe(true);
    expect(overlay).toMatchObject({ kind: "people", elapsedMs: 1408 });
    expect(overlay.alpha).toBeGreaterThan(0.99);
  });

  it("keeps the chapter territories lit and dims the rest", () => {
    const { step, hold } = directorWith();
    const chosen = new Set(scene.chapters.territory?.ids);

    step(storyCue(0, 4000));

    const frame = lastOf(hold((sinceMs) => storyCue(2, sinceMs), 1300));

    expect(Math.hypot(frame.view.x, frame.view.y)).toBeLessThanOrEqual(0.08 + 1e-9);
    expect(frame.view.z).toBeCloseTo(REST.z, 6);

    for (const [slot, territory] of scene.world.territories.entries()) {
      expect(frame.look.ringEmphasis[slot]).toBeCloseTo(chosen.has(territory.id) ? 1 : 0.22, 6);
    }
  });

  it("freezes an overlay's elapsed time once its chapter is no longer current", () => {
    const { step, hold } = directorWith();

    step(storyCue(0, 4000));
    hold((sinceMs) => storyCue(3, sinceMs), 800);

    const [leaving] = step(storyCue(1, 0)).look.overlays.filter(({ kind }) => kind === "decisions");

    expect(leaving.elapsedMs).toBe(800);
    expect(leaving.alpha).toBeLessThan(1);
  });
});

describe("cover", () => {
  it("zooms out centred, then slides beside the text, which waits for 55% of the tween", () => {
    const { director, step } = directorWith();

    director.seed({ x: 0.3, y: -0.2, z: 6 });

    const span = Math.abs(Math.log(6 / REST.z));
    const durMs = Math.min(1500, 700 + 260 * span);
    const entered = step(STORY_CUES.cover);

    expect(entered.introMs).toBeGreaterThanOrEqual(INTRO_END_MS + 2000);

    const early = step(STORY_CUES.cover, { dtMs: durMs * 0.3 - FRAME_MS });

    expect(early.look.offsetX).toBe(0);
    expect(early.view.z).toBeLessThan(6);
    expect(director.coverShown).toBe(false);

    step(STORY_CUES.cover, { dtMs: durMs * 0.3 });

    expect(director.coverShown).toBe(true);

    const rest = step(STORY_CUES.cover, { dtMs: durMs * 0.4 + FRAME_MS });

    expect(rest.view).toEqual({ x: 0, y: 0, z: expect.closeTo(REST.z, 6) });
    expect(rest.look.offsetX).toBeCloseTo(REST.ox, 6);
    expect(rest.look.hudAlpha).toBe(0);
    expect(director.isAnimating()).toBe(false);
  });

  it("keeps a short tween with no late slide when the zoom barely changes", () => {
    const { director, step } = directorWith();

    step(storyCue(3, 0));
    step(storyCue(3, 1300), { dtMs: 1300 });
    step(STORY_CUES.cover);
    step(STORY_CUES.cover, { dtMs: 700 });

    expect(director.settled).toBe(false);

    const settled = step(STORY_CUES.cover, { dtMs: 40 });

    expect(director.settled).toBe(true);
    expect(settled.view.z).toBeCloseTo(REST.z, 6);
    expect(settled.look.offsetX).toBeCloseTo(REST.ox, 6);
  });

  it("shows the cover straight away when it is the first thing on stage", () => {
    const { director, step } = directorWith();
    const frame = step(STORY_CUES.cover);

    expect(director.coverShown).toBe(true);
    expect(director.settled).toBe(true);
    expect(frame.view.z).toBeCloseTo(REST.z, 6);
  });
});

describe("explore and hand-off", () => {
  it("tweens to the overview at offset zero in 900ms and then rests", () => {
    const { director, step } = directorWith();

    step(STORY_CUES.cover);
    step(STORY_CUES.cover, { dtMs: 600 });
    step(STORY_CUES.explore);

    expect(director.settled).toBe(false);
    expect(director.coverShown).toBe(false);

    const done = step(STORY_CUES.explore, { dtMs: 900 });

    expect(director.settled).toBe(true);
    expect(done.view).toEqual({ x: 0, y: 0, z: 1 });
    expect([done.look.offsetX, done.look.offsetY]).toEqual([0, 0]);

    step(STORY_CUES.explore, { dtMs: 600 });

    expect(director.isAnimating()).toBe(false);
  });

  it("clears the hand-off when seeded with the map view", () => {
    const { director } = directorWith();

    director.handOff();
    expect(director.handedOff).toBe(true);

    director.seed({ x: 0, y: 0, z: 2 });
    expect(director.handedOff).toBe(false);
  });
});

describe("rest frames", () => {
  it("centres the ring at z 0.9 when no panel is attached", () => {
    const { step } = directorWith();
    const frame = step(STORY_CUES.cover, { panel: null });

    expect(frame.view.z).toBe(0.9);
    expect([frame.look.offsetX, frame.look.offsetY]).toEqual([0, 0]);
  });

  it("sits the ring above the panel on a phone", () => {
    const { step } = directorWith();
    const phone = { width: 390, height: 844 };
    const frame = step(STORY_CUES.cover, {
      viewport: phone,
      panel: { left: 20, top: 560, right: 370, bottom: 824 },
    });

    expect(frame.view.z).toBe(1);
    expect([frame.look.offsetX, frame.look.offsetY]).toEqual([0, 64 + 242 - 422]);
  });
});

describe("reduced motion", () => {
  it("lands everything at once and snaps the camera", () => {
    const { director, step } = directorWith(true);
    const opening = step(storyCue(0, 0));

    expect(opening.introMs).toBe(REDUCED_INTRO_MS);
    expect(director.landedMs).toBe(scene.endMs);

    const people = step(storyCue(1, 0));

    expect(people.look.overlays[0]).toEqual({ kind: "people", alpha: 1, elapsedMs: 0 });

    step(STORY_CUES.cover);
    step(STORY_CUES.cover);

    expect(director.coverShown).toBe(true);
    expect(director.isAnimating()).toBe(false);
  });
});
