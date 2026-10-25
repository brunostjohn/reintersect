import type { SceneId } from "$lib/components/scenes/types";
import { describe, expect, it } from "vitest";
import {
  MIN_ACTIVE_VISIBILITY,
  MIN_READY_VISIBILITY,
  normalizedVisibility,
  READY_DWELL_MS,
  selectVisibleScene,
  updateReadySince,
  type VisibilityEntry,
} from "./visibility";

const entry = (id: SceneId, overrides: Partial<VisibilityEntry> = {}): VisibilityEntry => ({
  id,
  visible: 0,
  readySince: null,
  manualPaused: false,
  completed: false,
  suspended: false,
  zeroSince: null,
  resetPending: false,
  replayIntent: false,
  ...overrides,
});

const select = (
  entries: readonly VisibilityEntry[],
  current: SceneId | null = null,
  overrides: Partial<Parameters<typeof selectVisibleScene>[0]> = {},
) =>
  selectVisibleScene({
    entries,
    current,
    now: 1000,
    documentVisible: true,
    ...overrides,
  });

describe("normalizedVisibility", () => {
  it("normalizes a tall frame against its full height", () => {
    expect(
      normalizedVisibility({
        intersectionHeight: 800,
        targetHeight: 2000,
      }),
    ).toBe(0.4);
  });

  it("clamps partial and invalid measurements", () => {
    expect(normalizedVisibility({ intersectionHeight: 100, targetHeight: 400 })).toBe(0.25);
    expect(normalizedVisibility({ intersectionHeight: 900, targetHeight: 400 })).toBe(1);
    expect(normalizedVisibility({ intersectionHeight: 100, targetHeight: 0 })).toBe(0);
    expect(
      normalizedVisibility({
        intersectionHeight: Number.NaN,
        targetHeight: 400,
      }),
    ).toBe(0);
  });
});

describe("updateReadySince", () => {
  it("starts readiness at the 50 percent threshold", () => {
    const waiting = entry("knows", { visible: MIN_READY_VISIBILITY - 0.01 });
    const ready = entry("knows", { visible: MIN_READY_VISIBILITY });

    expect(updateReadySince(waiting, 500)).toBeNull();
    expect(updateReadySince(ready, 500)).toBe(500);
    expect(updateReadySince({ ...ready, readySince: 300 }, 500)).toBe(300);
  });

  it("starts readiness at a scene's own lower floor", () => {
    const hero = entry("hero", { visible: 0.35, minVisibility: 0.3 });

    expect(updateReadySince(hero, 500)).toBe(500);
    expect(updateReadySince({ ...hero, visible: 0.29 }, 500)).toBeNull();
    expect(select([{ ...hero, readySince: 500 }])).toBe("hero");
  });

  it("clears readiness for paused or completed entries", () => {
    const paused = entry("knows", { visible: 1, manualPaused: true, readySince: 300 });
    const completed = entry("knows", { visible: 1, completed: true, readySince: 300 });
    const suspended = entry("knows", { visible: 1, suspended: true, readySince: 300 });
    const resetting = entry("knows", { visible: 1, resetPending: true, readySince: 300 });

    expect(updateReadySince(paused, 500)).toBeNull();
    expect(updateReadySince(completed, 500)).toBeNull();
    expect(updateReadySince(suspended, 500)).toBeNull();
    expect(updateReadySince(resetting, 500)).toBeNull();
  });
});

describe("selectVisibleScene", () => {
  it("waits for the full dwell so a rapid fly-by never starts", () => {
    const candidate = entry("knows", { visible: MIN_READY_VISIBILITY, readySince: 900 });

    expect(select([candidate])).toBeNull();
    expect(select([candidate], null, { now: 900 + READY_DWELL_MS })).toBe("knows");
  });

  it("keeps the current scene at the active boundary", () => {
    const current = entry("knows", { visible: MIN_ACTIVE_VISIBILITY, readySince: 0 });
    const next = entry("waiting", { visible: MIN_ACTIVE_VISIBILITY - 0.01, readySince: 700 });

    expect(select([current, next], "knows")).toBe("knows");
  });

  it("switches when a new scene qualifies while current is below 50 percent", () => {
    const current = entry("knows", { visible: MIN_ACTIVE_VISIBILITY - 0.01, readySince: 0 });
    const next = entry("waiting", { visible: MIN_READY_VISIBILITY, readySince: 700 });

    expect(select([current, next], "knows")).toBe("waiting");
  });

  it("retains the current scene on equal visibility", () => {
    const current = entry("knows", { visible: 0.8, readySince: 500 });
    const next = entry("waiting", { visible: 0.8, readySince: 500 });

    expect(select([next, current], "knows")).toBe("knows");
  });

  it("chooses the most visible ready scene when it is strictly ahead", () => {
    const current = entry("knows", { visible: 0.7, readySince: 500 });
    const next = entry("waiting", { visible: 0.85, readySince: 500 });

    expect(select([current, next], "knows")).toBe("waiting");
  });

  it("ignores paused, completed, and sub-threshold entries", () => {
    const paused = entry("decision", { visible: 1, readySince: 500, manualPaused: true });
    const completed = entry("agent", { visible: 1, readySince: 500, completed: true });
    const suspended = entry("remembers", { visible: 1, readySince: 500, suspended: true });
    const resetting = entry("hero", { visible: 1, readySince: 500, resetPending: true });
    const low = entry("knows", { visible: MIN_ACTIVE_VISIBILITY - 0.01, readySince: 500 });

    expect(select([paused, completed, suspended, resetting, low])).toBeNull();
  });

  it("returns no scene while the document is hidden", () => {
    const current = entry("knows", { visible: 1, readySince: 500 });

    expect(select([current], "knows", { documentVisible: false })).toBeNull();
  });

  it("pauses after the current scene drops below 50 percent", () => {
    const current = entry("knows", { visible: MIN_ACTIVE_VISIBILITY - 0.01, readySince: 500 });

    expect(select([current], "knows")).toBeNull();
  });

  it("hands an explicit replay the frame ahead of the dwell and a more visible neighbour", () => {
    const requested = entry("knows", { visible: MIN_ACTIVE_VISIBILITY, replayIntent: true });
    const neighbour = entry("waiting", { visible: 1, readySince: 500 });

    expect(select([neighbour, requested], "waiting")).toBe("knows");
  });

  it("ignores a replay request the scene can no longer honour", () => {
    const paused = entry("decision", { visible: 1, replayIntent: true, manualPaused: true });
    const completed = entry("agent", { visible: 1, replayIntent: true, completed: true });
    const suspended = entry("remembers", { visible: 1, replayIntent: true, suspended: true });
    const resetting = entry("hero", { visible: 1, replayIntent: true, resetPending: true });
    const low = entry("knows", { visible: MIN_ACTIVE_VISIBILITY - 0.01, replayIntent: true });

    expect(select([paused, completed, suspended, resetting, low])).toBeNull();
  });

  it("leaves a replaying scene selected while a neighbour is more visible", () => {
    const requested = entry("knows", { visible: 0.6, replayIntent: true, readySince: 500 });
    const neighbour = entry("waiting", { visible: 0.95, readySince: 500 });

    expect(select([requested, neighbour], "knows")).toBe("knows");
  });
});
