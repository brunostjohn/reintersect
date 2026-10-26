import type { ActivityEntry } from "$lib/components/activity/types";
import { Duration } from "effect";
import { describe, expect, it } from "vitest";
import {
  aroundCirclesOf,
  aroundView,
  awayHoursOf,
  holdRiverRows,
  homeTimeLabel,
  riverGroupsOf,
} from "./homeRiver";

const NOW = Date.UTC(2026, 9, 12, 15, 0);

const MINUTE = Duration.toMillis(Duration.minutes(1));

const entry = (id: string, lastEventAt: number): ActivityEntry => ({
  id,
  subjectKind: "conversation",
  subjectId: `post-${id}`,
  reason: "inConversation",
  actor: null,
  agentKind: null,
  circle: null,
  postId: `post-${id}`,
  refiledPostId: null,
  phase: "discussing",
  title: id,
  titleByMachine: false,
  verb: null,
  target: null,
  unread: true,
  needsYou: false,
  requestVerbs: [],
  streamKey: null,
  summary: null,
  unavailable: false,
  deleted: false,
  snoozed: false,
  lastEventAt,
});

describe("riverGroupsOf", () => {
  it("splits the last hour from earlier and drops empty groups", () => {
    const groups = riverGroupsOf(
      [entry("a", NOW - 5 * MINUTE), entry("b", NOW - 90 * MINUTE)],
      NOW,
    );

    expect(groups.map(({ id, entries }) => [id, entries.map(({ id: key }) => key)])).toStrictEqual([
      ["now", ["a"]],
      ["earlier", ["b"]],
    ]);
    expect(riverGroupsOf([entry("b", NOW - 90 * MINUTE)], NOW).map(({ id }) => id)).toStrictEqual([
      "earlier",
    ]);
  });
});

describe("aroundCirclesOf", () => {
  const team = (id: string, messages: number, apps: ReadonlyArray<number>) => ({
    team: {
      id,
      name: id,
      emoji: "🚀",
      slug: id,
      streamEntries: Array.from({ length: messages }, (_, index) => index),
      appStreams: apps.map((count) => ({
        conversations: Array.from({ length: count }, (_, index) => index),
      })),
    },
  });

  it("counts messages and app updates and hides quiet circles", () => {
    const around = aroundCirclesOf([
      team("quiet", 0, []),
      team("product", 2, [1, 2]),
      team("backend", 9, []),
    ]);

    expect(
      around.map(({ circle, messages, appUpdates }) => [circle.id, messages, appUpdates]),
    ).toStrictEqual([
      ["backend", 9, 0],
      ["product", 2, 3],
    ]);
  });

  it("skips memberships whose circle is not visible", () => {
    expect(aroundCirclesOf([{ team: null }])).toStrictEqual([]);
  });
});

describe("aroundView", () => {
  it("opens App streams when app updates are all the circle has", () => {
    expect(aroundView({ messages: 0, appUpdates: 2 })).toBe("apps");
  });

  it("opens the chat whenever there are new messages", () => {
    expect(aroundView({ messages: 3, appUpdates: 2 })).toBe("chat");
    expect(aroundView({ messages: 3, appUpdates: 0 })).toBe("chat");
  });
});

describe("awayHoursOf", () => {
  it("rounds the away window to whole hours", () => {
    expect(awayHoursOf({ startedAt: NOW - 14 * 60 * MINUTE - 20 * MINUTE, endedAt: NOW })).toBe(14);
  });
});

describe("homeTimeLabel", () => {
  it("shows only the time for today", () => {
    expect(homeTimeLabel(NOW - 30 * MINUTE, NOW)).toMatch(/\d{1,2}:\d{2}/);
    expect(homeTimeLabel(NOW - 30 * MINUTE, NOW)).not.toMatch(/day/);
  });

  it("names the weekday within the week and the date after that", () => {
    expect(homeTimeLabel(NOW - Duration.toMillis(Duration.days(2)), NOW)).toMatch(/day/);
    expect(homeTimeLabel(NOW - Duration.toMillis(Duration.days(20)), NOW)).toMatch(/Sep/);
  });
});

describe("holdRiverRows", () => {
  const row = (id: string) => ({ id });

  it("keeps the rows the visit opened with and leaves new ones for the next visit", () => {
    const first = holdRiverRows({
      held: null,
      since: 1,
      rows: [row("a"), row("b")],
      complete: true,
    });
    const later = holdRiverRows({
      held: first.held,
      since: 1,
      rows: [row("c"), row("a")],
      complete: true,
    });

    expect(later.rows).toEqual([row("a")]);
  });

  it("waits for the first complete read and starts over on the next visit", () => {
    const partial = holdRiverRows({ held: null, since: 1, rows: [row("a")], complete: false });

    expect(partial.held).toBeNull();
    expect(partial.rows).toEqual([row("a")]);

    const { held } = holdRiverRows({ held: null, since: 1, rows: [row("a")], complete: true });
    const next = holdRiverRows({ held, since: 2, rows: [row("b")], complete: true });

    expect(next.rows).toEqual([row("b")]);
    expect(next.held?.ids.has("b")).toBe(true);
  });
});
