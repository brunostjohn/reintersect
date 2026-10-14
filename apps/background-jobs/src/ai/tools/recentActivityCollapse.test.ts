import type { RecentActivityItem } from "./recentActivityCollapse";
import { describe, expect, it } from "@effect/vitest";
import { Duration } from "effect";
import {
  CHAT_SEND_COLLAPSE_WINDOW,
  collapseRepeats,
  isRecentActivityRepeat,
  recentActivityCollapseKey,
} from "./recentActivityCollapse";

const viewed = (postId: string, at: number): RecentActivityItem => ({
  kind: "postViewed",
  postId,
  at,
});

describe("collapseRepeats", () => {
  it("folds consecutive repeats into the newest item and keeps interleaved ones apart", () => {
    const items = [viewed("a", 5), viewed("a", 4), viewed("a", 3), viewed("b", 2), viewed("a", 1)];

    expect(collapseRepeats(items, isRecentActivityRepeat)).toStrictEqual([
      { item: viewed("a", 5), count: 3 },
      { item: viewed("b", 2), count: 1 },
      { item: viewed("a", 1), count: 1 },
    ]);
  });

  it("returns nothing for no items", () => {
    expect(collapseRepeats([], isRecentActivityRepeat)).toStrictEqual([]);
  });
});

describe("isRecentActivityRepeat", () => {
  const WINDOW = Duration.toMillis(CHAT_SEND_COLLAPSE_WINDOW);

  const sent = (teamId: string, at: number, postId: string | null = null): RecentActivityItem => ({
    kind: "chatMessageSent",
    messageId: `message-${at}`,
    teamId,
    postId,
    at,
  });

  const circleViewed = (
    view: "chat" | "board",
    at: number,
    teamId = "team-1",
  ): RecentActivityItem => ({ kind: "circleViewed", teamId, view, at });

  it("folds a burst of sends to one circle into the newest, across conversations", () => {
    const now = 10 * WINDOW;
    const items = [
      sent("team-1", now),
      sent("team-1", now - 1000, "post-1"),
      sent("team-1", now - WINDOW),
      sent("team-1", now - WINDOW - 1),
      sent("team-2", now - WINDOW - 2),
    ];

    expect(collapseRepeats(items, isRecentActivityRepeat)).toStrictEqual([
      { item: items[0], count: 3 },
      { item: items[3], count: 1 },
      { item: items[4], count: 1 },
    ]);
  });

  it("folds repeated views of one circle view and keeps other views and circles apart", () => {
    const items = [
      circleViewed("board", 9 * WINDOW),
      circleViewed("board", WINDOW),
      circleViewed("chat", 3),
      circleViewed("chat", 2, "team-2"),
      circleViewed("chat", 1, "team-2"),
    ];

    expect(collapseRepeats(items, isRecentActivityRepeat)).toStrictEqual([
      { item: items[0], count: 2 },
      { item: items[2], count: 1 },
      { item: items[3], count: 2 },
    ]);
  });

  it("keys chat edits by message", () => {
    const edited: RecentActivityItem = {
      kind: "chatMessageEdited",
      messageId: "message-1",
      teamId: "team-1",
      at: 2,
    };

    expect(isRecentActivityRepeat(edited, { ...edited, at: 1 })).toBe(true);
    expect(isRecentActivityRepeat(edited, { ...edited, messageId: "message-2", at: 1 })).toBe(
      false,
    );
  });
});

describe("recentActivityCollapseKey", () => {
  it("separates reactions by emoji and target", () => {
    const thumbs: RecentActivityItem = {
      kind: "reactionGiven",
      target: { type: "post", id: "post-1" },
      emoji: "👍",
      at: 1,
    };

    expect(recentActivityCollapseKey(thumbs)).toBe("reactionGiven:post:post-1:👍");
    expect(recentActivityCollapseKey({ ...thumbs, emoji: "🔥" })).not.toBe(
      recentActivityCollapseKey(thumbs),
    );
  });

  it("normalises search queries and keys replies by reply id", () => {
    const search: RecentActivityItem = {
      kind: "searched",
      query: "  Roadmap ",
      at: 1,
      selectedPostId: null,
      selectedCircleId: null,
      selectedMemberId: null,
    };

    expect(recentActivityCollapseKey(search)).toBe("searched:roadmap");
    expect(recentActivityCollapseKey({ kind: "replyEdited", replyId: "reply-1", at: 1 })).toBe(
      "replyEdited:reply-1",
    );
    expect(recentActivityCollapseKey({ kind: "postEdited", postId: "post-1", at: 1 })).toBe(
      "postEdited:post-1",
    );
    expect(recentActivityCollapseKey({ kind: "dmViewed", memberId: "bob", at: 1 })).toBe(
      "dmViewed:bob",
    );
  });
});
