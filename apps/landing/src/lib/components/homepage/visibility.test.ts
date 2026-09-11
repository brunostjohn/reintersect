import { describe, expect, it } from "vitest";
import {
  MIN_ACTIVE_VISIBILITY,
  MIN_READY_VISIBILITY,
  normalizedVisibility,
  READY_DWELL_MS,
  selectVisibleChapter,
  updateReadySince,
  type VisibilityEntry,
} from "./visibility";

const entry = (id: string, overrides: Partial<VisibilityEntry> = {}): VisibilityEntry => ({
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
  current: string | null = null,
  overrides: Partial<Parameters<typeof selectVisibleChapter>[0]> = {},
) =>
  selectVisibleChapter({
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
    const waiting = entry("compose", { visible: MIN_READY_VISIBILITY - 0.01 });
    const ready = entry("compose", { visible: MIN_READY_VISIBILITY });

    expect(updateReadySince(waiting, 500)).toBeNull();
    expect(updateReadySince(ready, 500)).toBe(500);
    expect(updateReadySince({ ...ready, readySince: 300 }, 500)).toBe(300);
  });

  it("clears readiness for paused or completed entries", () => {
    const paused = entry("compose", { visible: 1, manualPaused: true, readySince: 300 });
    const completed = entry("compose", { visible: 1, completed: true, readySince: 300 });
    const suspended = entry("compose", { visible: 1, suspended: true, readySince: 300 });
    const resetting = entry("compose", { visible: 1, resetPending: true, readySince: 300 });

    expect(updateReadySince(paused, 500)).toBeNull();
    expect(updateReadySince(completed, 500)).toBeNull();
    expect(updateReadySince(suspended, 500)).toBeNull();
    expect(updateReadySince(resetting, 500)).toBeNull();
  });
});

describe("selectVisibleChapter", () => {
  it("waits for the full dwell so a rapid fly-by never starts", () => {
    const candidate = entry("compose", { visible: MIN_READY_VISIBILITY, readySince: 900 });

    expect(select([candidate])).toBeNull();
    expect(select([candidate], null, { now: 900 + READY_DWELL_MS })).toBe("compose");
  });

  it("keeps the current chapter at the active boundary", () => {
    const current = entry("compose", { visible: MIN_ACTIVE_VISIBILITY, readySince: 0 });
    const next = entry("surface", { visible: MIN_ACTIVE_VISIBILITY - 0.01, readySince: 700 });

    expect(select([current, next], "compose")).toBe("compose");
  });

  it("switches when a new chapter qualifies while current is below 50 percent", () => {
    const current = entry("compose", { visible: MIN_ACTIVE_VISIBILITY - 0.01, readySince: 0 });
    const next = entry("surface", { visible: MIN_READY_VISIBILITY, readySince: 700 });

    expect(select([current, next], "compose")).toBe("surface");
  });

  it("retains the current chapter on equal visibility", () => {
    const current = entry("compose", { visible: 0.8, readySince: 500 });
    const next = entry("surface", { visible: 0.8, readySince: 500 });

    expect(select([next, current], "compose")).toBe("compose");
  });

  it("chooses the most visible ready chapter when it is strictly ahead", () => {
    const current = entry("compose", { visible: 0.7, readySince: 500 });
    const next = entry("surface", { visible: 0.85, readySince: 500 });

    expect(select([current, next], "compose")).toBe("surface");
  });

  it("ignores paused, completed, and sub-threshold entries", () => {
    const paused = entry("paused", { visible: 1, readySince: 500, manualPaused: true });
    const completed = entry("done", { visible: 1, readySince: 500, completed: true });
    const suspended = entry("suspended", { visible: 1, readySince: 500, suspended: true });
    const resetting = entry("resetting", { visible: 1, readySince: 500, resetPending: true });
    const low = entry("low", { visible: MIN_ACTIVE_VISIBILITY - 0.01, readySince: 500 });

    expect(select([paused, completed, suspended, resetting, low])).toBeNull();
  });

  it("returns no chapter while the document is hidden", () => {
    const current = entry("compose", { visible: 1, readySince: 500 });

    expect(select([current], "compose", { documentVisible: false })).toBeNull();
  });

  it("pauses after the current chapter drops below 50 percent", () => {
    const current = entry("compose", { visible: MIN_ACTIVE_VISIBILITY - 0.01, readySince: 500 });

    expect(select([current], "compose")).toBeNull();
  });

  it("hands an explicit replay the frame ahead of the dwell and a more visible neighbour", () => {
    const requested = entry("compose", { visible: MIN_ACTIVE_VISIBILITY, replayIntent: true });
    const neighbour = entry("surface", { visible: 1, readySince: 500 });

    expect(select([neighbour, requested], "surface")).toBe("compose");
  });

  it("ignores a replay request the chapter can no longer honour", () => {
    const paused = entry("paused", { visible: 1, replayIntent: true, manualPaused: true });
    const completed = entry("done", { visible: 1, replayIntent: true, completed: true });
    const suspended = entry("suspended", { visible: 1, replayIntent: true, suspended: true });
    const resetting = entry("resetting", { visible: 1, replayIntent: true, resetPending: true });
    const low = entry("low", { visible: MIN_ACTIVE_VISIBILITY - 0.01, replayIntent: true });

    expect(select([paused, completed, suspended, resetting, low])).toBeNull();
  });

  it("leaves a replaying chapter selected while a neighbour is more visible", () => {
    const requested = entry("compose", { visible: 0.6, replayIntent: true, readySince: 500 });
    const neighbour = entry("surface", { visible: 0.95, readySince: 500 });

    expect(select([requested, neighbour], "compose")).toBe("compose");
  });
});
