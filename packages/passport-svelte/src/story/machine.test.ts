import type { StoryState } from "./types";
import { describe, expect, it } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { toScene } from "#model/scene.ts";
import { initialStoryState, isPlaying, reduceStory, StoryEffect, StoryEvent } from "./machine";
import { buildSegments } from "./segments";

const segments = buildSegments(toScene(makePassportFixture(PASSPORT_FIXTURES.typical)));

const [timelapse] = segments;

const NO_EFFECTS: ReadonlyArray<StoryEffect> = [];

const run = (state: StoryState, ...events: ReadonlyArray<StoryEvent>) =>
  events.reduce(
    (current, event) => {
      const next = reduceStory({ segments, state: current.state, event });

      return { state: next.state, effects: [...current.effects, ...next.effects] };
    },
    { state, effects: NO_EFFECTS },
  );

const started = run(initialStoryState("story"), StoryEvent.Tick({ dtMs: 0 })).state;

const tick = (dtMs: number) => StoryEvent.Tick({ dtMs });

describe("tick", () => {
  it("starts on the first tick and reports it once", () => {
    const { state, effects } = run(initialStoryState("story"), tick(0), tick(16), tick(16));

    expect(effects).toEqual([StoryEffect.Started()]);
    expect(state).toMatchObject({ started: true, index: 0, elapsedMs: 32, playedMs: 32 });
  });

  it("advances to the next segment and carries the overflow", () => {
    const { state } = run(started, tick(timelapse.durationMs - 10), tick(30));

    expect(state).toMatchObject({ index: 1, elapsedMs: 20 });
  });

  it("does not move while paused, held or hidden", () => {
    const paused = run(started, StoryEvent.TogglePause(), tick(500)).state;
    const held = run(started, StoryEvent.Hold(), tick(500)).state;
    const hidden = run(started, StoryEvent.Hidden(), tick(500)).state;

    expect([paused, held, hidden].map((state) => state.elapsedMs)).toEqual([0, 0, 0]);
    expect([paused, held, hidden].some(isPlaying)).toBe(false);
  });

  it("resumes after release and when the page is visible again", () => {
    const released = run(started, StoryEvent.Hold(), StoryEvent.Release(), tick(40)).state;
    const visible = run(started, StoryEvent.Hidden(), StoryEvent.Visible(), tick(40)).state;

    expect([released.elapsedMs, visible.elapsedMs]).toEqual([40, 40]);
  });

  it("finishes on the cover and reports the played duration once", () => {
    const total = segments.reduce((sum, segment) => sum + segment.durationMs, 0);
    const ticks = Array.from({ length: Math.ceil(total / 100) + 5 }, () => tick(100));
    const { state, effects } = run(started, ...ticks);

    expect(state).toMatchObject({ mode: "cover", completed: true, index: 3 });
    expect(effects).toEqual([
      StoryEffect.Completed({
        endedBy: "finished",
        lastSegment: "decisions",
        durationMs: Math.round(state.playedMs),
      }),
    ]);
    expect(state.playedMs).toBeGreaterThanOrEqual(total);
  });
});

describe("navigation", () => {
  it("moves between segments and restarts the first on prev", () => {
    const forward = run(started, tick(300), StoryEvent.Next()).state;
    const back = run(forward, tick(200), StoryEvent.Prev()).state;
    const restart = run(back, tick(250), StoryEvent.Prev()).state;

    expect(forward).toMatchObject({ index: 1, elapsedMs: 0 });
    expect(back).toMatchObject({ index: 0, elapsedMs: 0 });
    expect(restart).toMatchObject({ index: 0, elapsedMs: 0, mode: "story" });
  });

  it("lands on the cover from the last segment as a finish", () => {
    const { state, effects } = run(
      started,
      tick(120),
      StoryEvent.Next(),
      StoryEvent.Next(),
      StoryEvent.Next(),
      StoryEvent.Next(),
    );

    expect(state.mode).toBe("cover");
    expect(effects).toEqual([
      StoryEffect.Completed({ endedBy: "finished", lastSegment: "decisions", durationMs: 120 }),
    ]);
  });

  it("skips to the cover from any part and reports it once", () => {
    const { state, effects } = run(
      started,
      StoryEvent.Next(),
      tick(450),
      StoryEvent.Skip(),
      StoryEvent.Skip(),
      StoryEvent.Next(),
    );

    expect(state).toMatchObject({ mode: "cover", completed: true, paused: false, held: false });
    expect(effects).toEqual([
      StoryEffect.Completed({ endedBy: "skipped", lastSegment: "people", durationMs: 450 }),
    ]);
  });

  it("toggles pause only during the story", () => {
    const paused = run(started, StoryEvent.TogglePause()).state;
    const resumed = run(paused, StoryEvent.TogglePause()).state;
    const cover = run(started, StoryEvent.Skip(), StoryEvent.TogglePause()).state;

    expect([paused.paused, resumed.paused, cover.paused]).toEqual([true, false, false]);
  });

  it("explores from the cover and comes back", () => {
    const cover = run(started, StoryEvent.Skip()).state;
    const map = run(cover, StoryEvent.Explore()).state;
    const back = run(map, StoryEvent.BackToCover()).state;

    expect([cover.mode, map.mode, back.mode]).toEqual(["cover", "map", "cover"]);
    expect(run(started, StoryEvent.Explore()).state.mode).toBe("story");
  });

  it("never reports a story that starts on the cover", () => {
    const { state, effects } = run(initialStoryState("cover"), tick(16), StoryEvent.Skip());

    expect(state).toMatchObject({ mode: "cover", completed: true });
    expect(effects).toEqual([]);
  });
});
