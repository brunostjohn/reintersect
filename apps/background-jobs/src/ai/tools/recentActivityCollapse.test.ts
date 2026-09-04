import type { RecentActivityItem } from "./recentActivityCollapse";
import { describe, expect, it } from "@effect/vitest";
import { collapseRepeats, recentActivityCollapseKey } from "./recentActivityCollapse";

const viewed = (postId: string, at: number): RecentActivityItem => ({
  kind: "postViewed",
  postId,
  at,
});

describe("collapseRepeats", () => {
  it("folds consecutive repeats into the newest item and keeps interleaved ones apart", () => {
    const items = [viewed("a", 5), viewed("a", 4), viewed("a", 3), viewed("b", 2), viewed("a", 1)];

    expect(collapseRepeats(items, recentActivityCollapseKey)).toStrictEqual([
      { item: viewed("a", 5), count: 3 },
      { item: viewed("b", 2), count: 1 },
      { item: viewed("a", 1), count: 1 },
    ]);
  });

  it("returns nothing for no items", () => {
    expect(collapseRepeats([], recentActivityCollapseKey)).toStrictEqual([]);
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
