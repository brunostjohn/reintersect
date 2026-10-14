import { describe, expect, it } from "@effect/vitest";
import { Duration, Option } from "effect";
import {
  currentCircle,
  decodeStructureState,
  deferCircle,
  dropCircle,
  encodeStructureState,
  everyCircleDeferred,
  finishCircle,
  initialStructureState,
  isStructureFinished,
  toCardsPhase,
  weekWindow,
  withoutCards,
  withTouchedCards,
} from "#chatImport/structure/state";

const ANCHOR = Date.parse("2026-10-10T12:00:00.000Z");

const WEEK = Duration.toMillis(Duration.days(7));

const start = (order: ReadonlyArray<string> = ["newest", "older"], weeksBack = 3) =>
  initialStructureState({
    anchorAtMs: ANCHOR,
    oldestAtMs: ANCHOR - weeksBack * WEEK + 1,
    order,
    maxWeeks: 13,
  });

describe("initialStructureState", () => {
  it("covers the history in weeks, capped at the window", () => {
    expect(start().weeks).toBe(3);
    expect(start(["only"], 40).weeks).toBe(13);
    expect(
      initialStructureState({ anchorAtMs: ANCHOR, oldestAtMs: ANCHOR, order: ["a"], maxWeeks: 13 })
        .weeks,
    ).toBe(1);
  });

  it("starts with the newest week of the most recently active circle", () => {
    const state = start();

    expect(currentCircle(state)).toEqual(Option.some("newest"));
    expect(weekWindow(state)).toEqual({
      after: new Date(ANCHOR - WEEK),
      through: new Date(ANCHOR),
    });
  });

  it("survives a round trip through storage", () => {
    const state = withTouchedCards(start(), ["post-1"]);

    expect(decodeStructureState(encodeStructureState(state))).toEqual(Option.some(state));
    expect(decodeStructureState({ version: 2 })).toEqual(Option.none());
  });
});

describe("structure order", () => {
  it("gives every circle its newest week before anyone's older week", () => {
    const first = finishCircle(start());
    const second = finishCircle(first);

    expect([first.week, Option.getOrNull(currentCircle(first))]).toEqual([0, "older"]);
    expect([second.week, Option.getOrNull(currentCircle(second))]).toEqual([1, "newest"]);
    expect(weekWindow(second)).toEqual({
      after: new Date(ANCHOR - 2 * WEEK),
      through: new Date(ANCHOR - WEEK),
    });
  });

  it("finishes after the last week of the last circle", () => {
    const done = [1, 2, 3, 4, 5, 6].reduce((state) => finishCircle(state), start());

    expect(isStructureFinished(done)).toBe(true);
    expect(currentCircle(done)).toEqual(Option.none());
  });

  it("moves a busy circle to the back and only waits once every circle was busy", () => {
    const once = deferCircle(start());
    const twice = deferCircle(once);

    expect(once.queue).toEqual(["older", "newest"]);
    expect(everyCircleDeferred(once)).toBe(false);
    expect(everyCircleDeferred(twice)).toBe(true);
    expect(withTouchedCards(twice, []).skips).toBe(0);
  });

  it("forgets a circle that stopped being a chat circle", () => {
    const dropped = dropCircle(start(), "newest");

    expect(dropped.order).toEqual(["older"]);
    expect(currentCircle(dropped)).toEqual(Option.some("older"));
    expect(isStructureFinished(dropCircle(dropped, "older"))).toBe(true);
  });

  it("refreshes the conversations a week touched before leaving the circle", () => {
    const placed = withTouchedCards(withTouchedCards(start(), ["post-1", "post-2"]), ["post-2"]);
    const refreshing = toCardsPhase(placed);

    expect(placed.cards).toEqual(["post-1", "post-2"]);
    expect(refreshing.phase).toBe("cards");
    expect(withoutCards(refreshing, ["post-1"]).cards).toEqual(["post-2"]);
    expect(finishCircle(refreshing)).toMatchObject({ phase: "place", cards: [] });
  });
});
