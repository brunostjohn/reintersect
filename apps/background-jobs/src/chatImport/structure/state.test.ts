import type { StructureState } from "#chatImport/structure/state";
import { describe, expect, it } from "@effect/vitest";
import { Array, Duration, Option } from "effect";
import {
  activeCircles,
  afterCircleCards,
  cardBatch,
  cardsOf,
  decodeStructureState,
  deferCircle,
  dropCircle,
  encodeStructureState,
  initialStructureState,
  nextWeek,
  wakeBatch,
  weekWindow,
  withoutCards,
  withoutWakes,
  withTouchedCards,
  withWakes,
} from "#chatImport/structure/state";

const ANCHOR = Date.parse("2026-10-10T12:00:00.000Z");

const WEEK = Duration.toMillis(Duration.days(7));

const start = (order: ReadonlyArray<string> = ["newest", "older"], weeksBack = 3) =>
  initialStructureState({
    anchorAtMs: ANCHOR,
    oldestAtMs: ANCHOR - weeksBack * WEEK + 1,
    order,
    maxWeeks: 13,
    cards: [],
  });

const card = (teamId: string, postId: string) => ({ teamId, postId });

const circleOf = (state: StructureState, teamId: string) =>
  Option.getOrThrow(Array.findFirst(state.circles, (circle) => circle.teamId === teamId));

const lanesOf = (state: StructureState) => Array.map(activeCircles(state), ({ teamId }) => teamId);

const finishWeek = (state: StructureState, teamId: string) =>
  nextWeek(state, circleOf(state, teamId));

describe("initialStructureState", () => {
  it("covers the history in weeks, capped at the window", () => {
    expect(start().weeks).toBe(3);
    expect(start(["only"], 40).weeks).toBe(13);
    expect(
      initialStructureState({
        anchorAtMs: ANCHOR,
        oldestAtMs: ANCHOR,
        order: ["a"],
        maxWeeks: 13,
        cards: [],
      }).weeks,
    ).toBe(1);
  });

  it("puts every circle on its newest week, most recently active circle first", () => {
    expect(activeCircles(start())).toEqual([
      { teamId: "newest", week: 0, phase: "place", batch: 0, failures: 0 },
      { teamId: "older", week: 0, phase: "place", batch: 0, failures: 0 },
    ]);
    expect(weekWindow({ anchorAtMs: ANCHOR, week: 0 })).toEqual({
      after: new Date(ANCHOR - WEEK),
      through: new Date(ANCHOR),
    });
  });

  it("survives a round trip through storage", () => {
    const state = withWakes(withTouchedCards(start(), [card("newest", "post-1")]), [
      { ...card("newest", "post-1"), wakeAtMs: Option.some(ANCHOR) },
    ]);

    expect(decodeStructureState(encodeStructureState(state))).toEqual(Option.some(state));
    expect(decodeStructureState({ ...encodeStructureState(state), version: 1 })).toEqual(
      Option.none(),
    );
  });

  it("queues the imported thread and fold conversations for their circle's first card pass", () => {
    const state = initialStructureState({
      anchorAtMs: ANCHOR,
      oldestAtMs: ANCHOR,
      order: ["newest", "older"],
      maxWeeks: 13,
      cards: [card("older", "thread-1"), card("newest", "fold-1")],
    });

    expect(cardsOf(state, "newest")).toEqual(["fold-1"]);
    expect(cardsOf(state, "older")).toEqual(["thread-1"]);

    const next = finishWeek(withoutCards(state, [card("newest", "fold-1")]), "newest");

    expect(lanesOf(next)).toEqual(["older"]);
    expect(cardsOf(next, "older")).toEqual(["thread-1"]);
  });
});

describe("circle lanes", () => {
  it("gives at most sixteen circles a lane, most recently active first", () => {
    const order = Array.makeBy(20, (index) => `circle-${index}`);

    expect(lanesOf(start(order))).toEqual(Array.take(order, 16));
  });

  it("hands the lane of a circle that finished its weeks to the next circle", () => {
    const order = Array.makeBy(17, (index) => `circle-${index}`);

    expect(lanesOf(finishWeek(start(order, 1), "circle-0"))).toEqual(Array.drop(order, 1));
  });

  it("moves each circle through its own weeks", () => {
    const ahead = finishWeek(finishWeek(start(), "older"), "older");

    expect(circleOf(ahead, "newest").week).toBe(0);
    expect(circleOf(ahead, "older").week).toBe(2);
    expect(weekWindow({ anchorAtMs: ANCHOR, week: circleOf(ahead, "older").week })).toEqual({
      after: new Date(ANCHOR - 3 * WEEK),
      through: new Date(ANCHOR - 2 * WEEK),
    });
  });

  it("finishes once every circle is past its last week", () => {
    const done = Array.reduce(Array.range(1, 3), start(), (state) =>
      finishWeek(finishWeek(state, "newest"), "older"),
    );

    expect(lanesOf(done)).toEqual([]);
    expect(done.circles).toHaveLength(2);
  });

  it("moves a busy circle behind the others", () => {
    expect(lanesOf(deferCircle(start(["a", "b", "c"]), "a"))).toEqual(["b", "c", "a"]);
  });

  it("forgets a circle that stopped being a chat circle", () => {
    const touched = withWakes(withTouchedCards(start(), [card("newest", "post-1")]), [
      { ...card("newest", "post-1"), wakeAtMs: Option.some(ANCHOR) },
    ]);
    const dropped = dropCircle(touched, "newest");

    expect(lanesOf(dropped)).toEqual(["older"]);
    expect(dropped.cards).toEqual([]);
    expect(dropped.wakes).toEqual([]);
    expect(lanesOf(dropCircle(dropped, "older"))).toEqual([]);
  });

  it("refreshes eight of a circle's touched conversations at a time before it leaves the week", () => {
    const posts = Array.makeBy(10, (index) => card("newest", `post-${index}`));
    const touched = withTouchedCards(start(), [
      ...posts,
      card("older", "post-x"),
      card("newest", "post-0"),
    ]);
    const refreshing = { ...circleOf(touched, "newest"), phase: "cards" as const };
    const first = afterCircleCards(withoutCards(touched, cardBatch(touched, "newest")), refreshing);
    const second = afterCircleCards(withoutCards(first, cardBatch(first, "newest")), refreshing);

    expect(cardBatch(touched, "newest")).toEqual(Array.take(posts, 8));
    expect(circleOf(first, "newest")).toMatchObject({ week: 0, phase: "cards" });
    expect(cardsOf(first, "newest")).toEqual(["post-8", "post-9"]);
    expect(circleOf(second, "newest")).toMatchObject({ week: 1, phase: "place" });
    expect(cardsOf(second, "older")).toEqual(["post-x"]);
  });
});

describe("settled wakes", () => {
  it("keeps one wake per conversation, earliest first, and drops it once a refresh asked", () => {
    const woken = withWakes(start(), [
      { ...card("newest", "post-1"), wakeAtMs: Option.some(ANCHOR + 3000) },
      { ...card("newest", "post-2"), wakeAtMs: Option.some(ANCHOR + 1000) },
      { ...card("older", "post-3"), wakeAtMs: Option.some(ANCHOR + 2000) },
    ]);
    const later = withWakes(woken, [
      { ...card("newest", "post-1"), wakeAtMs: Option.some(ANCHOR + 4000) },
      { ...card("newest", "post-2"), wakeAtMs: Option.none() },
    ]);

    expect(later.wakes).toEqual([
      { ...card("older", "post-3"), atMs: ANCHOR + 2000 },
      { ...card("newest", "post-1"), atMs: ANCHOR + 4000 },
    ]);
    expect(wakeBatch(woken)).toEqual([
      { ...card("newest", "post-2"), atMs: ANCHOR + 1000 },
      { ...card("older", "post-3"), atMs: ANCHOR + 2000 },
      { ...card("newest", "post-1"), atMs: ANCHOR + 3000 },
    ]);
    expect(
      withoutWakes(woken, [{ ...card("newest", "post-2"), atMs: ANCHOR + 1000 }]).wakes,
    ).toEqual([
      { ...card("newest", "post-1"), atMs: ANCHOR + 3000 },
      { ...card("older", "post-3"), atMs: ANCHOR + 2000 },
    ]);
  });

  it("settles the eight earliest wakes in one step", () => {
    const woken = withWakes(
      start(),
      Array.makeBy(10, (index) => ({
        ...card("newest", `post-${index}`),
        wakeAtMs: Option.some(ANCHOR + (10 - index) * 1000),
      })),
    );

    expect(Array.map(wakeBatch(woken), ({ postId }) => postId)).toEqual(
      Array.map(Array.reverse(Array.range(2, 9)), (index) => `post-${index}`),
    );
  });
});
