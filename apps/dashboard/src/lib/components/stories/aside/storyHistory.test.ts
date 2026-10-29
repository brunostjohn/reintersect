import type { StoryHistoryEntry, StoryHistoryPeriod } from "./types";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import {
  nextStoryHistoryShown,
  STORY_HISTORY_PAGE,
  STORY_HISTORY_PREVIEW,
  storyHistoryFeed,
  storyHistoryMemberIds,
  storyHistoryPage,
  storyHistoryRows,
} from "./storyHistory";

const NOW = new Date(2026, 9, 25, 15, 0).getTime();

const CLOCK = { now: NOW, locale: "en-GB" };

const at = (month: number, dayOfMonth: number, hour = 12) =>
  new Date(2026, month - 1, dayOfMonth, hour).getTime();

const day = (month: number, dayOfMonth: number): StoryHistoryPeriod => ({
  level: "day",
  year: 2026,
  month,
  day: dayOfMonth,
  lastYear: 2026,
});

const entry = (key: string, period: StoryHistoryPeriod | null): StoryHistoryEntry => ({
  key,
  period,
  gate: null,
  paragraph: { type: "paragraph", content: [{ type: "text", text: key }] },
});

const moment = (id: string, occurredAt: number) => ({
  id,
  momentKind: "decision" as const,
  momentTitle: `Decision ${id}`,
  occurredAt,
  gateKind: "story" as const,
  gateKey: "story",
});

const change = (id: string, changedAt: number, memberId: string | null = null) => ({
  id,
  at: changedAt,
  phase: "doing" as const,
  source: memberId === null ? ("machine" as const) : ("person" as const),
  memberId,
});

const keys = (items: ReadonlyArray<{ readonly key: string }>) => Array.map(items, ({ key }) => key);

describe("storyHistoryFeed", () => {
  it("merges entries, moments and status changes newest first", () => {
    const items = storyHistoryFeed({
      entries: [entry("e1", day(10, 16)), entry("e2", day(10, 20))],
      moments: [moment("m1", at(10, 18))],
      phaseChanges: [change("c1", at(10, 22))],
    });

    expect(keys(items)).toEqual(["phase:c1", "entry:e2", "moment:m1", "entry:e1"]);
  });

  it("puts a day's entry above that day's moments", () => {
    const items = storyHistoryFeed({
      entries: [entry("e1", day(10, 18))],
      moments: [moment("m1", at(10, 18, 17))],
      phaseChanges: [],
    });

    expect(keys(items)).toEqual(["entry:e1", "moment:m1"]);
  });

  it("files an undated entry right after the dated entry before it", () => {
    const items = storyHistoryFeed({
      entries: [entry("e1", day(10, 16)), entry("e2", null), entry("e3", day(10, 20))],
      moments: [],
      phaseChanges: [],
    });

    expect(keys(items)).toEqual(["entry:e3", "entry:e2", "entry:e1"]);
  });

  it("marks gated moments with their audience and drops rows that aren't moments", () => {
    const [gated] = storyHistoryFeed({
      entries: [],
      moments: [
        { ...moment("m1", at(10, 18)), gateKind: "circle" as const, gateKey: "circle:team-design" },
        { ...moment("m2", at(10, 17)), momentKind: null },
      ],
      phaseChanges: [],
    });

    expect(gated).toMatchObject({ kind: "moment", gate: "circle:team-design" });
  });
});

describe("storyHistoryRows", () => {
  it("labels a day once and joins its items on the rail", () => {
    const rows = storyHistoryRows({
      items: storyHistoryFeed({
        entries: [entry("e1", day(10, 24))],
        moments: [moment("m1", at(10, 24, 9)), moment("m2", at(10, 16))],
        phaseChanges: [],
      }),
      clock: CLOCK,
    });

    expect(rows).toMatchObject([
      { type: "item", key: "entry:e1", label: "Yesterday", continues: true },
      { type: "item", key: "moment:m1", label: null, continues: true },
      { type: "item", key: "moment:m2", label: "16 Oct", continues: false },
    ]);
  });

  it("adds month labels only when the list spans months", () => {
    const rows = storyHistoryRows({
      items: storyHistoryFeed({
        entries: [],
        moments: [moment("m1", at(10, 16)), moment("m2", at(9, 3))],
        phaseChanges: [],
      }),
      clock: CLOCK,
    });

    expect(rows).toMatchObject([
      { type: "month", label: "October" },
      { type: "item", key: "moment:m1", continues: false },
      { type: "month", label: "September" },
      { type: "item", key: "moment:m2", continues: false },
    ]);
  });
});

describe("storyHistoryPage", () => {
  it("previews a few, then shows a page at a time", () => {
    const items = storyHistoryFeed({
      entries: [],
      moments: Array.makeBy(30, (index) => moment(`m${index}`, at(10, 1) + index)),
      phaseChanges: [],
    });

    expect(storyHistoryPage({ items, shown: STORY_HISTORY_PREVIEW })).toMatchObject({
      more: true,
    });
    expect(nextStoryHistoryShown(STORY_HISTORY_PREVIEW)).toBe(STORY_HISTORY_PAGE);
    expect(nextStoryHistoryShown(STORY_HISTORY_PAGE)).toBe(2 * STORY_HISTORY_PAGE);
    expect(storyHistoryPage({ items, shown: 2 * STORY_HISTORY_PAGE }).more).toBe(false);
  });
});

describe("storyHistoryMemberIds", () => {
  it("collects the people who changed the status, once each", () => {
    const items = storyHistoryFeed({
      entries: [],
      moments: [],
      phaseChanges: [
        change("c1", at(10, 1), "member-b"),
        change("c2", at(10, 2), "member-a"),
        change("c3", at(10, 3), "member-b"),
        change("c4", at(10, 4)),
      ],
    });

    expect(storyHistoryMemberIds(items)).toEqual(["member-a", "member-b"]);
  });
});
