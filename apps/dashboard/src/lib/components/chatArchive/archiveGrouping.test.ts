import { describe, expect, it } from "vitest";
import {
  ARCHIVE_GROUPING_WINDOW_MS,
  continuesArchiveGroup,
  formatArchiveDay,
  formatReplySummary,
  showsArchiveChannelLabel,
  sortArchiveChannelIds,
  startsArchiveDay,
} from "./archiveGrouping";

const NOON = new Date(2026, 2, 4, 12, 0).getTime();

const message = (
  createdAt: number,
  overrides: Partial<{ authorId: string | null; channel: string }> = {},
) => ({
  createdAt,
  authorId: overrides.authorId === undefined ? "person-1" : overrides.authorId,
  authorSourceUserId: "U1",
  sourceChannelId: overrides.channel ?? "C1",
});

describe("startsArchiveDay", () => {
  it("starts a day at the proven list start", () => {
    expect(startsArchiveDay({ message: message(NOON), previous: undefined })).toBe(true);
  });

  it("renders the smaller variant when the neighbour is not loaded", () => {
    expect(startsArchiveDay({ message: message(NOON), previous: null })).toBe(false);
  });

  it("compares local calendar days of loaded neighbours", () => {
    const sameDay = message(NOON - 60_000);
    const dayBefore = message(new Date(2026, 2, 3, 23, 59).getTime());

    expect(startsArchiveDay({ message: message(NOON), previous: sameDay })).toBe(false);
    expect(startsArchiveDay({ message: message(NOON), previous: dayBefore })).toBe(true);
  });
});

describe("continuesArchiveGroup", () => {
  it("never groups the first row of the list", () => {
    expect(continuesArchiveGroup({ message: message(NOON), previous: undefined })).toBe(false);
  });

  it("renders the compact variant when the neighbour is not loaded", () => {
    expect(continuesArchiveGroup({ message: message(NOON), previous: null })).toBe(true);
  });

  it("groups the same author in the same channel within five minutes", () => {
    const previous = message(NOON - ARCHIVE_GROUPING_WINDOW_MS);

    expect(continuesArchiveGroup({ message: message(NOON), previous })).toBe(true);
  });

  it.each([
    ["a different author", message(NOON - 1000, { authorId: "person-2" })],
    ["a different channel", message(NOON - 1000, { channel: "C2" })],
    ["a gap over five minutes", message(NOON - ARCHIVE_GROUPING_WINDOW_MS - 1)],
  ])("breaks the group for %s", (_label, previous) => {
    expect(continuesArchiveGroup({ message: message(NOON), previous })).toBe(false);
  });

  it("breaks the group across midnight", () => {
    const beforeMidnight = new Date(2026, 2, 3, 23, 58).getTime();
    const afterMidnight = new Date(2026, 2, 4, 0, 1).getTime();

    expect(
      continuesArchiveGroup({ message: message(afterMidnight), previous: message(beforeMidnight) }),
    ).toBe(false);
  });

  it("falls back to the Slack user id when the person row is gone", () => {
    const previous = message(NOON - 1000, { authorId: null });

    expect(continuesArchiveGroup({ message: message(NOON, { authorId: null }), previous })).toBe(
      true,
    );
  });
});

describe("formatArchiveDay", () => {
  it("names today and yesterday", () => {
    expect(formatArchiveDay({ createdAt: NOON, now: NOON + 1000 })).toBe("Today");
    expect(formatArchiveDay({ createdAt: NOON - 86_400_000, now: NOON })).toBe("Yesterday");
  });

  it("omits the year inside the current year", () => {
    const createdAt = new Date(2026, 0, 12, 9).getTime();

    expect(formatArchiveDay({ createdAt, now: NOON })).toBe("Monday, January 12");
  });

  it("includes the year for older days", () => {
    const createdAt = new Date(2025, 11, 30, 9).getTime();

    expect(formatArchiveDay({ createdAt, now: NOON })).toBe("Tuesday, December 30, 2025");
  });
});

describe("formatReplySummary", () => {
  it("counts replies and dates the last one", () => {
    const latestReplyAt = new Date(2026, 1, 20).getTime();

    expect(formatReplySummary({ replyCount: 3, latestReplyAt, now: NOON })).toBe(
      "3 replies · Last reply Feb 20",
    );
  });

  it("uses the singular and skips a missing date", () => {
    expect(formatReplySummary({ replyCount: 1, latestReplyAt: null, now: NOON })).toBe("1 reply");
  });
});

describe("channel helpers", () => {
  it("sorts and dedupes channel ids", () => {
    expect(sortArchiveChannelIds(["C3", "C1", "C3", "C2"])).toEqual(["C1", "C2", "C3"]);
  });

  it("labels rows only when more than one channel is visible", () => {
    expect(showsArchiveChannelLabel({ channelCount: 1, selectedCount: 0 })).toBe(false);
    expect(showsArchiveChannelLabel({ channelCount: 3, selectedCount: 0 })).toBe(true);
    expect(showsArchiveChannelLabel({ channelCount: 3, selectedCount: 1 })).toBe(false);
    expect(showsArchiveChannelLabel({ channelCount: 3, selectedCount: 2 })).toBe(true);
  });
});
