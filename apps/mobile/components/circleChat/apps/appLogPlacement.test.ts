/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { AppLogPlacedRow } from "./types";
import { logScrollState, splitArrivals, unknownKeys } from "./appLogArrivals";
import { appLogPlacedItems, newAboveKey, newestCreatedAt } from "./appLogPlacement";

const NOW = new Date(2026, 9, 13, 15, 0).getTime();

const MINUTE_MS = 60_000;

const DAY_MS = 24 * 60 * MINUTE_MS;

const row = (
  id: string,
  ago: number,
  { stream = "github", postId = `post-${id}` }: { stream?: string; postId?: string } = {},
): AppLogPlacedRow => ({ id, appStreamId: stream, postId, createdAt: NOW - ago });

const NEWEST_FIRST = [
  row("today-2", 5 * MINUTE_MS),
  row("today-1", 7 * MINUTE_MS),
  row("yesterday-2", DAY_MS),
  row("yesterday-1", DAY_MS + 30 * MINUTE_MS),
  row("last-week", 6 * DAY_MS),
];

describe("day separators", () => {
  it("opens each day above its newest event, newest day first", () => {
    const items = appLogPlacedItems({ rows: NEWEST_FIRST, newAbove: null });

    expect(items.filter(({ day }) => day).map(({ key }) => key)).toStrictEqual([
      "today-2",
      "yesterday-2",
      "last-week",
    ]);
  });
});

describe("runs", () => {
  const placed = (rows: ReadonlyArray<AppLogPlacedRow>) =>
    appLogPlacedItems({ rows, newAbove: null }).at(-1);
  const base = row("b", 10 * MINUTE_MS);

  it("starts a run at the top, for a new stream, or after a gap over five minutes", () => {
    expect(placed([base])?.runStart).toBe(true);
    expect(placed([row("a", 9 * MINUTE_MS), base])?.runStart).toBe(false);
    expect(placed([row("a", 9 * MINUTE_MS, { stream: "ci" }), base])?.runStart).toBe(true);
    expect(placed([row("a", 4 * MINUTE_MS), base])?.runStart).toBe(true);
  });

  it("shows the topic when the run starts or the conversation changes", () => {
    const same = row("a", 9 * MINUTE_MS, { postId: base.postId });

    expect(placed([same, base])?.showTopic).toBe(false);
    expect(placed([row("a", 9 * MINUTE_MS), base])?.showTopic).toBe(true);
  });
});

describe("newAboveKey", () => {
  it("marks the first event that was already seen, under everything newer", () => {
    const watermarks = new Map([["github", NOW - 10 * MINUTE_MS]]);

    expect(newAboveKey({ rows: NEWEST_FIRST, watermarks })).toBe("yesterday-2");
    expect(newAboveKey({ rows: NEWEST_FIRST, watermarks: null })).toBeNull();
    expect(newAboveKey({ rows: NEWEST_FIRST, watermarks: new Map() })).toBeNull();
  });

  it("puts the New divider on that row", () => {
    const items = appLogPlacedItems({ rows: NEWEST_FIRST, newAbove: "yesterday-2" });

    expect(items.filter(({ newAbove }) => newAbove).map(({ key }) => key)).toStrictEqual([
      "yesterday-2",
    ]);
  });
});

describe("newestCreatedAt", () => {
  it("finds the newest loaded event", () => {
    expect(newestCreatedAt(NEWEST_FIRST)).toBe(NOW - 5 * MINUTE_MS);
    expect(newestCreatedAt([])).toBeNull();
  });
});

describe("arrivals", () => {
  const keyOf = ({ id }: AppLogPlacedRow) => id;
  const arrived = [row("new-2", MINUTE_MS), row("new-1", 2 * MINUTE_MS), ...NEWEST_FIRST];
  const known = new Set(NEWEST_FIRST.map(keyOf));

  it("holds events that arrive above the rows the reader has seen", () => {
    const split = splitArrivals({ rows: arrived, known, keyOf });

    expect(split.held.map(keyOf)).toStrictEqual(["new-2", "new-1"]);
    expect(split.shown.map(keyOf)).toStrictEqual(NEWEST_FIRST.map(keyOf));
  });

  it("shows everything before the first page lands or when nothing overlaps", () => {
    expect(splitArrivals({ rows: arrived, known: null, keyOf }).held).toStrictEqual([]);
    expect(splitArrivals({ rows: arrived, known: new Set(["gone"]), keyOf }).held).toStrictEqual(
      [],
    );
  });

  it("lists rows the reader hasn't been shown", () => {
    expect(unknownKeys({ rows: arrived, known, keyOf })).toStrictEqual(["new-2", "new-1"]);
  });

  it("treats the resting top as the head and a screen of scroll as away", () => {
    const state = (offset: number) => logScrollState({ offset, restingTop: -96, viewport: 700 });

    expect(state(-96)).toStrictEqual({ atHead: true, away: false });
    expect(state(-92)).toStrictEqual({ atHead: true, away: false });
    expect(state(40)).toStrictEqual({ atHead: false, away: false });
    expect(state(700)).toStrictEqual({ atHead: false, away: true });
  });
});
