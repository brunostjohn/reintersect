import { describe, expect, it } from "vitest";
import { buildSortPath, deterministicUlid } from "#ulid";
import { deriveFeedEvents, deriveReplyEvents } from "./derive.ts";

const at = (ms: number) => new Date(ms);

describe("deriveReplyEvents", () => {
  it("derives interleaved threads in DFS order with deterministic ids", () => {
    const derived = deriveReplyEvents({
      rootPostId: "post-1",
      comments: [
        { id: "reply-a", createdAt: at(1000), repliesToId: null },
        { id: "sub-a1", createdAt: at(3000), repliesToId: "reply-a" },
        { id: "reply-b", createdAt: at(2000), repliesToId: null },
        { id: "sub-b1", createdAt: at(4000), repliesToId: "reply-b" },
      ],
    });

    const rootA = deterministicUlid(1000, "reply-a");
    const rootB = deterministicUlid(2000, "reply-b");

    expect(derived.map(({ replyId }) => replyId)).toEqual([
      "reply-a",
      "reply-b",
      "sub-a1",
      "sub-b1",
    ]);
    const byReply = new Map(derived.map((event) => [event.replyId, event]));
    expect(byReply.get("reply-a")?.sortPath).toBe(rootA);
    expect(byReply.get("reply-a")?.parentId).toBeNull();
    expect(byReply.get("sub-a1")?.sortPath).toBe(
      buildSortPath(rootA, deterministicUlid(3000, "sub-a1")),
    );
    expect(byReply.get("sub-a1")?.parentId).toBe(rootA);
    expect(byReply.get("sub-b1")?.sortPath).toBe(
      buildSortPath(rootB, deterministicUlid(4000, "sub-b1")),
    );

    const sorted = [...derived].sort((a, b) => (a.sortPath < b.sortPath ? -1 : 1));
    expect(sorted.map(({ replyId }) => replyId)).toEqual([
      "reply-a",
      "sub-a1",
      "reply-b",
      "sub-b1",
    ]);
  });

  it("defers children that sort before their same-millisecond parent", () => {
    const derived = deriveReplyEvents({
      rootPostId: "post-1",
      comments: [
        { id: "a-child", createdAt: at(1000), repliesToId: "z-parent" },
        { id: "z-parent", createdAt: at(1000), repliesToId: null },
      ],
    });

    expect(derived.map(({ replyId }) => replyId)).toEqual(["z-parent", "a-child"]);
    expect(derived[1]?.parentId).toBe(deterministicUlid(1000, "z-parent"));
  });

  it("reuses existing events verbatim and derives only the gap", () => {
    const existingParent = {
      id: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
      sortPath: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
      replyId: "reply-a",
    };

    const derived = deriveReplyEvents({
      rootPostId: "post-1",
      comments: [
        { id: "reply-a", createdAt: at(1000), repliesToId: null },
        { id: "sub-a1", createdAt: at(2000), repliesToId: "reply-a" },
      ],
      existing: [existingParent],
    });

    expect(derived).toHaveLength(1);
    expect(derived[0]?.replyId).toBe("sub-a1");
    expect(derived[0]?.parentId).toBe(existingParent.id);
    expect(derived[0]?.sortPath).toBe(
      buildSortPath(existingParent.sortPath, deterministicUlid(2000, "sub-a1")),
    );
  });

  it("is idempotent: a second run over the same inputs derives nothing", () => {
    const comments = [
      { id: "reply-a", createdAt: at(1000), repliesToId: null },
      { id: "sub-a1", createdAt: at(2000), repliesToId: "reply-a" },
    ];
    const first = deriveReplyEvents({ rootPostId: "post-1", comments });
    const second = deriveReplyEvents({
      rootPostId: "post-1",
      comments,
      existing: first,
    });

    expect(second).toEqual([]);
  });

  it("throws on unresolvable parents instead of looping", () => {
    expect(() =>
      deriveReplyEvents({
        rootPostId: "post-1",
        comments: [{ id: "sub-a1", createdAt: at(1000), repliesToId: "missing" }],
      }),
    ).toThrow(/unresolvable parents/);
  });
});

describe("deriveFeedEvents", () => {
  it("mints one deterministic event per post and skips existing ones", () => {
    const posts = [
      { id: "post-1", createdAt: at(1000), appStreamId: null, promotedAt: null },
      { id: "post-2", createdAt: at(2000), appStreamId: null, promotedAt: null },
    ];

    const first = deriveFeedEvents({ teamId: "team-1", posts });
    expect(first).toEqual([
      {
        activitySortPath: deterministicUlid(1000, "post-1"),
        id: deterministicUlid(1000, "post-1"),
        teamId: "team-1",
        postId: "post-1",
        sortPath: deterministicUlid(1000, "post-1"),
      },
      {
        activitySortPath: deterministicUlid(2000, "post-2"),
        id: deterministicUlid(2000, "post-2"),
        teamId: "team-1",
        postId: "post-2",
        sortPath: deterministicUlid(2000, "post-2"),
      },
    ]);

    const second = deriveFeedEvents({
      teamId: "team-1",
      posts,
      existing: first.map(({ postId }) => ({ postId })),
    });
    expect(second).toEqual([]);
  });

  it("skips unpromoted app conversations and mints events for promoted ones", () => {
    const derived = deriveFeedEvents({
      teamId: "team-1",
      posts: [
        { id: "app-unpromoted", createdAt: at(1000), appStreamId: "stream-1", promotedAt: null },
        { id: "app-promoted", createdAt: at(2000), appStreamId: "stream-1", promotedAt: at(3000) },
      ],
    });

    expect(derived.map(({ postId }) => postId)).toEqual(["app-promoted"]);
    expect(derived[0]?.id).toBe(deterministicUlid(2000, "app-promoted"));
  });
});
