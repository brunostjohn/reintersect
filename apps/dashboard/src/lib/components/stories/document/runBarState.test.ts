import { Duration, Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  STORY_RUN_BAR_WINDOW,
  type StoryRunBarRun,
  storyRunBarExpiresAt,
  storyRunBarNextExpiry,
  storyRunBarView,
  storyRunBarViews,
  storyRunCaretInside,
  storyRunsLeftBehind,
} from "./runBarState";

const FINISHED_AT = Date.UTC(2026, 9, 24, 12);

const WINDOW_MS = Duration.toMillis(STORY_RUN_BAR_WINDOW);

const STEERED = {
  blockId: "block-c",
  exact: "two days",
  prefix: "usually takes ",
  suffix: ".",
  start: 50,
};

const run = (overrides: Partial<StoryRunBarRun> = {}): StoryRunBarRun => ({
  id: "run-1",
  kind: "prompt",
  state: "applied",
  anchor: null,
  settledAt: null,
  undoRequestedAt: null,
  retryOfRunId: null,
  segmentBlockIds: ["block-a", "block-b"],
  createdAt: FINISHED_AT - 8000,
  finishedAt: FINISHED_AT,
  ...overrides,
});

const viewOf = (target: StoryRunBarRun, now = FINISHED_AT + 1000, runs = [target]) =>
  storyRunBarView({ run: target, runs, now });

describe("storyRunBarView", () => {
  it("offers Undo and Try again on the segment's first block once the run applied", () => {
    expect(Option.getOrNull(viewOf(run()))).toStrictEqual({
      kind: "actions",
      runId: "run-1",
      blockId: "block-a",
      segmentBlockIds: ["block-a", "block-b"],
      expiresAt: FINISHED_AT + WINDOW_MS,
    });
  });

  it("shows the conflict line when someone edited the segment before Undo landed", () => {
    expect(Option.map(viewOf(run({ state: "undoConflict" })), ({ kind }) => kind)).toStrictEqual(
      Option.some("conflict"),
    );
  });

  it("goes away 15 minutes after the run finished", () => {
    expect(Option.isSome(viewOf(run(), FINISHED_AT + WINDOW_MS - 1))).toBe(true);
    expect(Option.isNone(viewOf(run(), FINISHED_AT + WINDOW_MS))).toBe(true);
  });

  it("counts the window from when the run was asked while it has no finish time", () => {
    const unfinished = run({ finishedAt: null });

    expect(storyRunBarExpiresAt(unfinished)).toBe(unfinished.createdAt + WINDOW_MS);
  });

  it("stays away once the run is settled, undo is requested, or it was tried again", () => {
    const retried = run();
    const retry = run({ id: "run-2", retryOfRunId: "run-1", state: "queued" });

    expect(Option.isNone(viewOf(run({ settledAt: FINISHED_AT + 10 })))).toBe(true);
    expect(Option.isNone(viewOf(run({ undoRequestedAt: FINISHED_AT + 10 })))).toBe(true);
    expect(Option.isNone(viewOf(retried, FINISHED_AT + 1000, [retried, retry]))).toBe(true);
  });

  it("never shows for runs that are still writing or were undone, or for a prompt's own failure", () => {
    for (const state of ["queued", "gathering", "streaming", "failed", "empty", "undone"]) {
      expect(Option.isNone(viewOf(run({ state })))).toBe(true);
    }
    expect(Option.isNone(viewOf(run({ segmentBlockIds: [] })))).toBe(true);
  });
});

describe("a failed Steer", () => {
  const failedSteer = (overrides: Partial<StoryRunBarRun> = {}) =>
    run({ kind: "steer", state: "failed", anchor: STEERED, segmentBlockIds: [], ...overrides });

  it("shows the failure with Try again on the passage it was steering", () => {
    expect(Option.getOrNull(viewOf(failedSteer()))).toStrictEqual({
      kind: "failed",
      runId: "run-1",
      blockId: "block-c",
      segmentBlockIds: ["block-c"],
      expiresAt: FINISHED_AT + WINDOW_MS,
    });
  });

  it("treats a Steer that wrote nothing as a failure too", () => {
    expect(Option.map(viewOf(failedSteer({ state: "empty" })), ({ kind }) => kind)).toStrictEqual(
      Option.some("failed"),
    );
  });

  it("gives way once it's tried again, settled or out of its window", () => {
    const failed = failedSteer();
    const retry = run({ id: "run-2", kind: "steer", retryOfRunId: "run-1", state: "queued" });

    expect(Option.isNone(viewOf(failed, FINISHED_AT + 1000, [failed, retry]))).toBe(true);
    expect(Option.isNone(viewOf(failedSteer({ settledAt: FINISHED_AT + 10 })))).toBe(true);
    expect(Option.isNone(viewOf(failedSteer(), FINISHED_AT + WINDOW_MS))).toBe(true);
  });

  it("has nowhere to show when its passage can't be read", () => {
    expect(Option.isNone(viewOf(failedSteer({ anchor: null })))).toBe(true);
    expect(Option.isNone(viewOf(failedSteer({ anchor: { blockId: "block-c" } })))).toBe(true);
  });
});

describe("a refused Try again", () => {
  const original = run();
  const refused = (overrides: Partial<StoryRunBarRun> = {}) =>
    run({
      id: "run-2",
      state: "failed",
      retryOfRunId: "run-1",
      segmentBlockIds: [],
      createdAt: FINISHED_AT + 500,
      finishedAt: FINISHED_AT + 900,
      ...overrides,
    });

  it("replaces the run's bar with the refusal on the same segment", () => {
    const retry = refused();
    const runs = [original, retry];

    expect(Option.isNone(viewOf(original, FINISHED_AT + 1000, runs))).toBe(true);
    expect(Option.getOrNull(viewOf(retry, FINISHED_AT + 1000, runs))).toStrictEqual({
      kind: "refused",
      runId: "run-2",
      blockId: "block-a",
      segmentBlockIds: ["block-a", "block-b"],
      expiresAt: FINISHED_AT + 900 + WINDOW_MS,
    });
  });

  it("shows a Steer's refused Try again the same way", () => {
    const steered = run({ kind: "steer", anchor: STEERED, segmentBlockIds: ["block-c"] });
    const retry = refused({ kind: "steer", anchor: STEERED });

    expect(
      Option.map(viewOf(retry, FINISHED_AT + 1000, [steered, retry]), ({ kind }) => kind),
    ).toStrictEqual(Option.some("refused"));
  });

  it("leaves a failed retry of a failed prompt to the prompt block", () => {
    const failedPrompt = run({ state: "failed", segmentBlockIds: [] });
    const retry = refused();

    expect(Option.isNone(viewOf(retry, FINISHED_AT + 1000, [failedPrompt, retry]))).toBe(true);
  });

  it("offers Try again on a failed retry of a Steer that had failed too", () => {
    const failedSteer = run({
      kind: "steer",
      state: "failed",
      anchor: STEERED,
      segmentBlockIds: [],
    });
    const retry = refused({ kind: "steer", anchor: STEERED });

    expect(
      Option.map(viewOf(retry, FINISHED_AT + 1000, [failedSteer, retry]), ({ kind }) => kind),
    ).toStrictEqual(Option.some("failed"));
  });
});

describe("storyRunBarViews", () => {
  it("returns one bar per live run and the soonest expiry to wake up for", () => {
    const later = run({ id: "run-2", finishedAt: FINISHED_AT + 60_000, segmentBlockIds: ["c"] });
    const views = storyRunBarViews({ runs: [run(), later], now: FINISHED_AT + 1000 });

    expect(views.map(({ runId }) => runId)).toStrictEqual(["run-1", "run-2"]);
    expect(storyRunBarNextExpiry(views)).toStrictEqual(Option.some(FINISHED_AT + WINDOW_MS));
    expect(storyRunBarNextExpiry([])).toStrictEqual(Option.none());
  });
});

describe("leaving the segment", () => {
  const views = storyRunBarViews({ runs: [run()], now: FINISHED_AT + 1000 });

  it("keeps the bar while the caret is inside the segment", () => {
    expect(storyRunCaretInside(views[0], ["block-b"])).toBe(true);
    expect(storyRunsLeftBehind({ views, caretBlockIds: ["block-b"] })).toStrictEqual([]);
  });

  it("settles the run when they type somewhere else", () => {
    expect(storyRunsLeftBehind({ views, caretBlockIds: ["block-z"] })).toStrictEqual(["run-1"]);
    expect(storyRunsLeftBehind({ views, caretBlockIds: [] })).toStrictEqual(["run-1"]);
  });
});
