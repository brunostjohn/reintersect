import type { StructureState } from "#chatImport/structure/state";
import type { LaneResult, LaneRun } from "#chatImport/structure/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Cause, Duration, Option } from "effect";
import { STRUCTURE_BACKOFF, STRUCTURE_FAILED_STEP_DELAY } from "#chatImport/structure/constants";
import { holdsForOutage, laneResult, mergeLanes } from "#chatImport/structure/merge";
import {
  cardsOf,
  findCircle,
  initialStructureState,
  withTouchedCards,
} from "#chatImport/structure/state";

const ANCHOR = Date.parse("2026-10-10T12:00:00.000Z");

const FAILED_STEP_MS = Duration.toMillis(STRUCTURE_FAILED_STEP_DELAY);

const start = (order: ReadonlyArray<string>) =>
  initialStructureState({
    anchorAtMs: ANCHOR,
    oldestAtMs: ANCHOR - Duration.toMillis(Duration.days(14)) + 1,
    order,
    maxWeeks: 13,
    cards: [],
  });

const card = (teamId: string, postId: string) => ({ teamId, postId });

const circleOf = (state: StructureState, teamId: string) =>
  Option.getOrThrow(findCircle(state, teamId));

const worked = (result: LaneResult): LaneRun => ({ result, failure: Option.none() });

const failed = (result: LaneResult): LaneRun => ({
  result,
  failure: Option.some({ cause: Cause.fail("lane failed"), cards: [] }),
});

const bothFailed = (state: StructureState) => [
  failed(laneResult(circleOf(state, "a"), [])),
  failed(laneResult(circleOf(state, "b"), [])),
];

const bothHeld = (state: StructureState) =>
  mergeLanes(state, [
    laneResult(circleOf(state, "a"), [{ _tag: "Held" }]),
    laneResult(circleOf(state, "b"), [{ _tag: "Held" }]),
  ]).state;

describe("mergeLanes", () => {
  it("saves every lane's progress and adds up their spend, messages and conversations", () => {
    const state = start(["a", "b"]);
    const progress = mergeLanes(state, [
      {
        ...laneResult(circleOf(state, "a"), [{ _tag: "Placed", touchedPostIds: ["post-a"] }]),
        costUsd: 0.25,
        messages: 10,
        conversations: 2,
      },
      {
        ...laneResult(circleOf(state, "b"), [{ _tag: "Placed", touchedPostIds: [] }]),
        costUsd: 0.5,
        messages: 4,
        conversations: 1,
      },
    ]);

    expect(progress).toMatchObject({ costUsd: 0.75, messages: 14, conversations: 3, delayMs: 0 });
    expect(progress.state.circles).toEqual([
      { teamId: "a", week: 0, phase: "place", batch: 1, failures: 0 },
      { teamId: "b", week: 0, phase: "place", batch: 1, failures: 0 },
    ]);
    expect(cardsOf(progress.state, "a")).toEqual(["post-a"]);
  });

  it("keeps a circle moving while another steps aside, and waits briefly when every lane stepped aside", () => {
    const state = start(["a", "b"]);
    const moved = mergeLanes(state, [
      laneResult(circleOf(state, "a"), [{ _tag: "Deferred" }]),
      laneResult(circleOf(state, "b"), [{ _tag: "WeekDone" }]),
    ]);
    const idle = mergeLanes(state, [
      laneResult(circleOf(state, "a"), [{ _tag: "Deferred" }]),
      laneResult(circleOf(state, "b"), [{ _tag: "Deferred" }]),
    ]);

    expect(moved.delayMs).toBe(0);
    expect(Array.map(moved.state.circles, ({ teamId, week }) => [teamId, week])).toEqual([
      ["b", 1],
      ["a", 0],
    ]);
    expect(idle.delayMs).toBe(Duration.toMillis(STRUCTURE_BACKOFF));
  });

  it("waits the failed-step delay when nothing moved and a lane failed, gave up or was held", () => {
    const state = start(["a", "b"]);
    const retrying = mergeLanes(state, [
      laneResult(circleOf(state, "a"), [{ _tag: "Deferred" }]),
      laneResult(circleOf(state, "b"), [{ _tag: "Retrying", failures: 1 }]),
    ]);
    const gaveUp = mergeLanes(state, [
      laneResult(circleOf(state, "a"), [{ _tag: "Abandoned", dropped: [] }]),
    ]);
    const held = mergeLanes(state, [
      laneResult(circleOf(state, "a"), [{ _tag: "Held" }]),
      laneResult(circleOf(state, "b"), [{ _tag: "Stalled" }]),
    ]);
    const mixed = mergeLanes(state, [
      laneResult(circleOf(state, "a"), [{ _tag: "Retrying", failures: 1 }]),
      laneResult(circleOf(state, "b"), [{ _tag: "WeekDone" }]),
    ]);

    expect(retrying.delayMs).toBe(FAILED_STEP_MS);
    expect(gaveUp.delayMs).toBe(FAILED_STEP_MS);
    expect(held.delayMs).toBe(FAILED_STEP_MS);
    expect(held.state).toEqual({ ...state, outageHolds: 1 });
    expect(mixed.delayMs).toBe(0);
  });

  it("counts a failed lane on the same batch and moves to the next batch once it gives up", () => {
    const state = start(["a"]);
    const retrying = mergeLanes(state, [
      laneResult(circleOf(state, "a"), [{ _tag: "Retrying", failures: 1 }]),
    ]);
    const gaveUp = mergeLanes(retrying.state, [
      laneResult(circleOf(retrying.state, "a"), [{ _tag: "Abandoned", dropped: [] }]),
    ]);

    expect(circleOf(retrying.state, "a")).toMatchObject({ week: 0, batch: 0, failures: 1 });
    expect(circleOf(gaveUp.state, "a")).toEqual({
      teamId: "a",
      week: 0,
      phase: "place",
      batch: 1,
      failures: 0,
    });
  });

  it("keeps the conversations that refreshed and counts a failure only for the ones that did not", () => {
    const touched = withTouchedCards(start(["a"]), [card("a", "post-1"), card("a", "post-2")]);
    const refreshing = mergeLanes(touched, [
      laneResult(circleOf(touched, "a"), [{ _tag: "WeekDone" }]),
    ]).state;
    const partly = mergeLanes(refreshing, [
      laneResult(circleOf(refreshing, "a"), [
        {
          _tag: "Refreshed",
          done: [card("a", "post-1")],
          settled: [{ ...card("a", "post-1"), wakeAtMs: Option.some(ANCHOR) }],
        },
        { _tag: "Retrying", failures: 1 },
      ]),
    ]);
    const gaveUp = mergeLanes(partly.state, [
      laneResult(circleOf(partly.state, "a"), [
        { _tag: "Abandoned", dropped: [card("a", "post-2")] },
      ]),
    ]);

    expect(partly.delayMs).toBe(0);
    expect(cardsOf(partly.state, "a")).toEqual(["post-2"]);
    expect(partly.state.wakes).toEqual([{ ...card("a", "post-1"), atMs: ANCHOR }]);
    expect(circleOf(partly.state, "a")).toMatchObject({ week: 0, phase: "cards", failures: 1 });
    expect(circleOf(gaveUp.state, "a")).toMatchObject({
      week: 1,
      phase: "place",
      batch: 1,
      failures: 0,
    });
    expect(gaveUp.state.cards).toEqual([]);
    expect(gaveUp.state.wakes).toEqual([{ ...card("a", "post-1"), atMs: ANCHOR }]);
  });

  it("refreshes the conversations a week touched, keeps their wakes, then moves to the next week", () => {
    const touched = withTouchedCards(start(["a"]), [card("a", "post-1")]);
    const placed = mergeLanes(touched, [
      laneResult(circleOf(touched, "a"), [{ _tag: "WeekDone" }]),
    ]).state;
    const refreshed = mergeLanes(placed, [
      laneResult(circleOf(placed, "a"), [
        {
          _tag: "Refreshed",
          done: [card("a", "post-1")],
          settled: [{ ...card("a", "post-1"), wakeAtMs: Option.some(ANCHOR) }],
        },
      ]),
    ]).state;

    expect(circleOf(placed, "a")).toMatchObject({ week: 0, phase: "cards" });
    expect(circleOf(refreshed, "a")).toMatchObject({ week: 1, phase: "place" });
    expect(refreshed.wakes).toEqual([{ ...card("a", "post-1"), atMs: ANCHOR }]);
  });

  it("forgets a circle that closed without touching the others", () => {
    const state = withTouchedCards(start(["a", "b"]), [card("a", "post-1"), card("b", "post-2")]);
    const closed = mergeLanes(state, [laneResult(circleOf(state, "a"), [{ _tag: "Closed" }])]);

    expect(Array.map(closed.state.circles, ({ teamId }) => teamId)).toEqual(["b"]);
    expect(closed.state.cards).toEqual([card("b", "post-2")]);
  });
});

describe("holdsForOutage", () => {
  it("calls an outage when two or more lanes tried to work and every one of them failed", () => {
    const state = start(["a", "b", "c"]);

    expect(
      holdsForOutage(state, [
        failed(laneResult(circleOf(state, "a"), [])),
        failed(laneResult(circleOf(state, "b"), [])),
        worked(laneResult(circleOf(state, "c"), [{ _tag: "Deferred" }])),
      ]),
    ).toBe(true);
  });

  it("keeps the normal failure count when a lane fails alone or another lane worked", () => {
    const state = start(["a", "b", "c"]);

    expect(
      holdsForOutage(state, [
        failed(laneResult(circleOf(state, "a"), [])),
        worked(laneResult(circleOf(state, "b"), [{ _tag: "WeekDone" }])),
      ]),
    ).toBe(false);
    expect(
      holdsForOutage(state, [
        failed(laneResult(circleOf(state, "a"), [])),
        failed(laneResult(circleOf(state, "b"), [])),
        worked(laneResult(circleOf(state, "c"), [{ _tag: "Placed", touchedPostIds: [] }])),
      ]),
    ).toBe(false);
    expect(
      holdsForOutage(state, [
        failed(laneResult(circleOf(state, "a"), [])),
        failed(
          laneResult(circleOf(state, "b"), [
            { _tag: "Refreshed", done: [card("b", "post-1")], settled: [] },
          ]),
        ),
      ]),
    ).toBe(false);
  });

  it("stops holding after twelve outage steps in a row, so the thirteenth counts its failures", () => {
    const steps = Array.scan(Array.range(1, 12), start(["a", "b"]), (state) => bothHeld(state));
    const held = Array.lastNonEmpty(steps);
    const counted = mergeLanes(held, [
      laneResult(circleOf(held, "a"), [{ _tag: "Retrying", failures: 1 }]),
      laneResult(circleOf(held, "b"), [{ _tag: "Retrying", failures: 1 }]),
    ]);

    expect(
      Array.every(Array.take(steps, 12), (state) => holdsForOutage(state, bothFailed(state))),
    ).toBe(true);
    expect(held.outageHolds).toBe(12);
    expect(held.circles).toEqual(start(["a", "b"]).circles);
    expect(holdsForOutage(held, bothFailed(held))).toBe(false);
    expect(Array.map(counted.state.circles, ({ failures }) => failures)).toEqual([1, 1]);
    expect(counted.state.outageHolds).toBe(12);
    expect(counted.delayMs).toBe(FAILED_STEP_MS);
  });

  it("starts the outage count again once any lane places, refreshes or finishes a week", () => {
    const held = { ...start(["a", "b"]), outageHolds: 5 };
    const placed = mergeLanes(held, [
      laneResult(circleOf(held, "a"), [{ _tag: "Held" }]),
      laneResult(circleOf(held, "b"), [{ _tag: "Placed", touchedPostIds: [] }]),
    ]);
    const finishedWeek = mergeLanes(held, [
      laneResult(circleOf(held, "a"), [{ _tag: "WeekDone" }]),
    ]);
    const refreshed = mergeLanes(held, [
      laneResult(circleOf(held, "a"), [{ _tag: "Refreshed", done: [], settled: [] }]),
    ]);
    const retrying = mergeLanes(held, [
      laneResult(circleOf(held, "a"), [{ _tag: "Retrying", failures: 1 }]),
    ]);

    expect(placed.state.outageHolds).toBe(0);
    expect(finishedWeek.state.outageHolds).toBe(0);
    expect(refreshed.state.outageHolds).toBe(0);
    expect(retrying.state.outageHolds).toBe(5);
    expect(bothHeld(held).outageHolds).toBe(6);
  });
});
