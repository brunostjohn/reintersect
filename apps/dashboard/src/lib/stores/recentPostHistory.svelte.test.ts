import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getRecentPostGroupLabel,
  getRecentPostId,
  getRecentPostTime,
  normalizeRecentPostVisits,
  RECENT_POST_HISTORY_LIMIT,
  RECENT_POST_HISTORY_RETENTION_MS,
  RecentPostHistoryStore,
  recentPostHistoryStorageKey,
} from "$lib/stores/recentPostHistory.svelte";

const NOW = new Date("2026-08-06T12:00:00-07:00").getTime();

const replayWrites = () => {
  vi.mocked(localStorage.getItem).mockImplementation(
    (key) =>
      [...vi.mocked(localStorage.setItem).mock.calls]
        .reverse()
        .find(([storedKey]) => storedKey === key)?.[1] ?? null,
  );
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.clearAllMocks();
  replayWrites();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("RecentPostHistoryStore", () => {
  it("keeps the latest twenty unique posts in most-recent order", () => {
    const history = new RecentPostHistoryStore("member-1");

    for (const index of Array.from(
      { length: RECENT_POST_HISTORY_LIMIT + 1 },
      (_, itemIndex) => itemIndex,
    )) {
      history.record(`post-${index}`, NOW + index);
    }

    expect(history.visits).toHaveLength(RECENT_POST_HISTORY_LIMIT);
    expect(history.visits[0]).toEqual({ postId: "post-20", visitedAt: NOW });
    expect(history.visits.at(-1)?.postId).toBe("post-1");

    history.record("post-10", NOW);

    expect(history.visits[0]?.postId).toBe("post-10");
    expect(history.visits.filter(({ postId }) => postId === "post-10")).toHaveLength(1);
  });

  it("separates browser history by workspace member", () => {
    new RecentPostHistoryStore("member-1").record("post-1", NOW);

    expect(new RecentPostHistoryStore("member-1").visits).toEqual([
      { postId: "post-1", visitedAt: NOW },
    ]);
    expect(new RecentPostHistoryStore("member-2").visits).toEqual([]);
    expect(localStorage.setItem).toHaveBeenCalledWith(
      recentPostHistoryStorageKey("member-1"),
      expect.any(String),
    );
  });

  it("drops duplicate and expired persisted entries", () => {
    const visits = normalizeRecentPostVisits(
      [
        { postId: "current", visitedAt: NOW + 10_000 },
        { postId: "current", visitedAt: NOW - 1000 },
        { postId: "expired", visitedAt: NOW - RECENT_POST_HISTORY_RETENTION_MS - 1 },
      ],
      NOW,
    );

    expect(visits).toEqual([{ postId: "current", visitedAt: NOW }]);
  });

  it("drops malformed entries without losing valid history", () => {
    expect(
      normalizeRecentPostVisits([
        { postId: "valid", visitedAt: NOW },
        { postId: 42, visitedAt: NOW },
      ]),
    ).toEqual([{ postId: "valid", visitedAt: NOW }]);
  });

  it("purges expired entries from storage when workspace history initializes", () => {
    const storageKey = recentPostHistoryStorageKey("member-1");
    localStorage.setItem(
      storageKey,
      JSON.stringify([
        { postId: "current", visitedAt: NOW },
        { postId: "expired", visitedAt: NOW - RECENT_POST_HISTORY_RETENTION_MS - 1 },
      ]),
    );

    const history = new RecentPostHistoryStore("member-1");

    expect(history.visits).toEqual([{ postId: "current", visitedAt: NOW }]);
    expect(localStorage.setItem).toHaveBeenLastCalledWith(
      storageKey,
      JSON.stringify([{ postId: "current", visitedAt: NOW }]),
    );
  });
});

describe("recent post presentation", () => {
  it("recognizes only canonical post routes", () => {
    expect(getRecentPostId("/circles/general/conversation/post-1")).toBe("post-1");
    expect(getRecentPostId("/circles/general/conversation/post-1/")).toBe("post-1");
    expect(getRecentPostId("/circles/general")).toBeUndefined();
    expect(getRecentPostId("/notifications/post-1")).toBeUndefined();
    expect(getRecentPostId("/circles/general/conversation/post-1/edit")).toBeUndefined();
  });

  it("formats compact times only for visits from today", () => {
    expect(getRecentPostTime(NOW - 30_000, NOW)).toBe("now");
    expect(getRecentPostTime(NOW - 12 * 60_000, NOW)).toBe("12m");
    expect(getRecentPostTime(NOW - 3 * 60 * 60_000, NOW)).toBe("3h");
    expect(getRecentPostTime(NOW - 24 * 60 * 60_000, NOW)).toBeUndefined();
    expect(getRecentPostGroupLabel(NOW, NOW)).toBe("Today");
    expect(getRecentPostGroupLabel(NOW - 24 * 60 * 60_000, NOW)).toBe("Yesterday");
  });
});
