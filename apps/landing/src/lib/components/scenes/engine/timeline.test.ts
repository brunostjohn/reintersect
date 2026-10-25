import type { SceneStep } from "./types";
import { describe, expect, it } from "vitest";
import {
  buildSceneTimeline,
  buildSceneTrack,
  CAMERA_TRAVEL_MS,
  CURSOR_APPROACH_MS,
  cameraAt,
  cameraEase,
  cursorAt,
  DITHER_SETTLE_MS,
  ditherAt,
  enterEase,
  OVERVIEW_CAMERA,
} from "./timeline";

const STEPS = [
  { id: "question", durationMs: 400, readHoldMs: 1000, dither: { order: 0 } },
  {
    id: "hint",
    durationMs: 200,
    readHoldMs: 800,
    camera: { target: "hint", zoom: 1.6 },
    dither: { order: 1, find: { target: "hint-source", strength: 1 } },
  },
  { id: "source", durationMs: 0, readHoldMs: 900, click: "hint-source" },
  { id: "why", durationMs: 300, readHoldMs: 900, hover: "status:m1" },
] as const satisfies readonly SceneStep[];

describe("scene track", () => {
  const track = buildSceneTrack(STEPS);

  it("runs entrance, camera travel and the reading hold in sequence", () => {
    expect(
      track.cues.map(({ id, at, enteredAt, readAt, end }) => [id, at, enteredAt, readAt, end]),
    ).toEqual([
      ["question", 0, 400, 400, 1400],
      ["hint", 1400, 1600, 1600 + CAMERA_TRAVEL_MS, 2200 + 800],
      ["source", 3000, 3000, 3000, 3900],
      ["why", 3900, 4200, 4200, 5100],
    ]);
    expect(track.durationMs).toBe(5100);
  });

  it("makes every held step a beat that starts with its cursor approach", () => {
    expect(track.beats).toEqual([
      { id: "question", at: 0, settledAt: 400 },
      { id: "hint", at: 1400, settledAt: 2200 },
      { id: "source", at: 3000 - CURSOR_APPROACH_MS, settledAt: 3000 },
      { id: "why", at: 3900 - CURSOR_APPROACH_MS, settledAt: 4200 },
    ]);
  });

  it("holds the overview until a camera step's entrance settles, then travels linearly", () => {
    expect(cameraAt(track, 1599)).toEqual(OVERVIEW_CAMERA);
    expect(cameraAt(track, 1600)).toEqual({ key: "hint", target: "hint", zoom: 1.6, progress: 0 });
    expect(cameraAt(track, 1600 + CAMERA_TRAVEL_MS / 2).progress).toBeCloseTo(0.5);
    expect(cameraAt(track, 5100).progress).toBe(1);
  });

  it("keeps the shared framing on desktop while a compact-only cue moves the phone camera", () => {
    const phoneTrack = buildSceneTrack([
      ...STEPS,
      { id: "drawer", durationMs: 300, camera: { target: "drawer", compactOnly: true } },
    ]);
    const at = phoneTrack.cues.at(-1)?.enteredAt ?? 0;

    expect(cameraAt(phoneTrack, at - 1).compact).toBeUndefined();
    expect(cameraAt(phoneTrack, at)).toMatchObject({
      key: "hint",
      target: "hint",
      zoom: 1.6,
      progress: 1,
      compact: { key: "drawer", target: "drawer", zoom: 1, progress: 0 },
    });
  });

  it("approaches, presses and fades the cursor around a click", () => {
    expect(cursorAt(track, 3000 - CURSOR_APPROACH_MS - 1).opacity).toBe(0);
    expect(cursorAt(track, 3000)).toMatchObject({ target: "hint-source", travel: 1, press: 0 });
    expect(cursorAt(track, 3080).press).toBeCloseTo(1);
    expect(cursorAt(track, 3000 + 240 + 180).opacity).toBe(0);
  });

  it("tracks a hovered target without pressing until its hold ends", () => {
    const hover = cursorAt(track, 4400);

    expect(hover).toMatchObject({ from: "hint-source", target: "status:m1", trackTarget: true });
    expect(hover.press).toBe(0);
    expect(hover.opacity).toBe(1);
  });

  it("settles dither from noise into order with the find patch", () => {
    expect(ditherAt(track, 0)).toEqual({ order: 1, find: null });
    expect(ditherAt(track, DITHER_SETTLE_MS).order).toBe(0);

    const settling = ditherAt(track, 1400 + DITHER_SETTLE_MS / 2);
    expect(settling.order).toBeGreaterThan(0);
    expect(settling.order).toBeLessThan(1);
    expect(settling.find?.target).toBe("hint-source");

    expect(ditherAt(track, 5100)).toEqual({
      order: 1,
      find: { target: "hint-source", strength: 1 },
    });
  });
});

describe("buildSceneTimeline", () => {
  const timeline = buildSceneTimeline({
    id: "knows",
    steps: STEPS,
    state: (clock) => ({
      question: clock.progress("question"),
      hint: clock.progress("hint", enterEase),
      tag: clock.span("question", { delayMs: 200, durationMs: 100 }),
      since: clock.since("source"),
      reached: clock.reached("why"),
    }),
  });

  it("exposes the track's beats and duration", () => {
    expect(timeline.durationMs).toBe(5100);
    expect(timeline.beats).toHaveLength(4);
  });

  it("derives every channel of the frame from elapsed time", () => {
    const frame = timeline.frameAt(250);

    expect(frame.state).toEqual({ question: 0.625, hint: 0, tag: 0.5, since: 0, reached: false });
    expect(frame.camera).toEqual(OVERVIEW_CAMERA);
  });

  it("clamps the clock so the finished frame is stable past the end", () => {
    expect(timeline.frameAt(99_999)).toEqual(timeline.frameAt(5100));
    expect(timeline.frameAt(Number.NaN)).toEqual(timeline.frameAt(0));
  });

  it("lets a scene override the dither channel", () => {
    const hero = buildSceneTimeline({
      id: "hero",
      steps: STEPS,
      state: () => null,
      dither: (clock, cue) => ({ ...cue, order: clock.elapsedMs / 5100 }),
    });

    expect(hero.frameAt(2550).dither.order).toBeCloseTo(0.5);
  });
});

describe("easing", () => {
  it("pins the camera curve's endpoints and keeps entrances monotonic", () => {
    expect(cameraEase(0)).toBeCloseTo(0);
    expect(cameraEase(1)).toBeCloseTo(1);

    const samples = Array.from({ length: 11 }, (_, index) => enterEase(index / 10));
    expect(samples.every((value, index) => index === 0 || value >= (samples[index - 1] ?? 0))).toBe(
      true,
    );
  });
});
