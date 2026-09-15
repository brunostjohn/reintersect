import type { PostUnreadStateOptions, UnreadReplyRef } from "$lib/components/teams/postView/types";
import { flushSync } from "svelte";
import { describe, expect, it } from "vitest";
import { PostUnreadState } from "./postUnreadState.svelte";

const refs: UnreadReplyRef[] = [
  { eventId: "a", replyId: "a", parentReplyId: null, createdAt: 10, sortPath: "a" },
  { eventId: "b", replyId: "b", parentReplyId: null, createdAt: 20, sortPath: "b" },
  { eventId: "c", replyId: "c", parentReplyId: null, createdAt: 30, sortPath: "c" },
  { eventId: "d", replyId: "d", parentReplyId: "c", createdAt: 40, sortPath: "cd" },
  { eventId: "e", replyId: "e", parentReplyId: "a", createdAt: 50, sortPath: "ae" },
].sort((left, right) => left.sortPath.localeCompare(right.sortPath));

const createVisit = (initial: Partial<PostUnreadStateOptions> = {}) => {
  const data = $state<PostUnreadStateOptions>({
    ready: true,
    refs,
    postTime: 0,
    threads: [],
    viewport: null,
    viewportPosition: null,
    ...initial,
  });
  const holder: { visit?: PostUnreadState } = {};
  const cleanup = $effect.root(() => {
    holder.visit = new PostUnreadState(data);
  });
  flushSync();
  if (!holder.visit) throw new Error("Missing visit");
  return { data, visit: holder.visit, cleanup };
};

describe("post unread visit", () => {
  it.each(["before", "after"] as const)(
    "offers unread navigation %s the reply run without marking replies seen",
    (viewportPosition) => {
      const { visit, data, cleanup } = createVisit({ viewportPosition });
      expect(visit.ready).toBe(true);
      expect(visit.canObserve).toBe(false);
      expect(visit.totalUnread).toBe(5);
      expect(visit.firstUnread?.replyId).toBe("a");
      expect(visit.unreadDirection).toBe(viewportPosition === "after" ? "above" : "below");

      data.viewportPosition = null;
      flushSync();
      expect(visit.unreadDirection).toBeUndefined();
      expect(visit.canObserve).toBe(false);
      expect(visit.totalUnread).toBe(5);

      data.viewportPosition = "inside";
      data.viewport = { first: { sortPath: "b" }, last: { sortPath: "c" } };
      flushSync();
      expect(visit.canObserve).toBe(true);
      expect(visit.firstUnread?.replyId).toBe("a");
      expect(visit.unreadDirection).toBe("above");
      cleanup();
    },
  );

  it("keeps skipped replies unread after optimistic and persisted watermarks advance", () => {
    const { visit, data, cleanup } = createVisit();
    const settled = visit.observe("c");
    expect(visit.totalUnread).toBe(4);
    data.postTime = 30;
    flushSync();
    settled?.(true);
    flushSync();
    expect(visit.isUnread("a")).toBe(true);
    expect(visit.isUnread("b")).toBe(true);
    expect(visit.isUnread("c")).toBe(false);
    cleanup();

    const reopened = createVisit({ postTime: 30 });
    expect(reopened.visit.isUnread("a")).toBe(false);
    expect(reopened.visit.isUnread("b")).toBe(false);
    expect(reopened.visit.isUnread("c")).toBe(false);
    expect(reopened.visit.totalUnread).toBe(2);
    reopened.cleanup();
  });

  it("captures one complete baseline and keeps thread boundaries independent", () => {
    const { visit, data, cleanup } = createVisit({ ready: false, postTime: undefined });
    expect(visit.ready).toBe(false);
    expect(visit.observe("a")).toBeUndefined();
    data.postTime = 20;
    data.threads = [{ commentId: "c", lastSeenSubreplyTime: 40 }];
    data.ready = true;
    flushSync();
    expect(visit.totalUnread).toBe(2);
    expect(visit.isUnread("e")).toBe(true);
    expect(visit.isUnread("d")).toBe(false);
    data.threads = [];
    data.postTime = 100;
    flushSync();
    expect(visit.totalUnread).toBe(2);
    cleanup();
  });

  it("restores failed observations without allowing an old failure to undo a newer success", () => {
    const { visit, cleanup } = createVisit();
    const first = visit.observe("a");
    expect(visit.isUnread("a")).toBe(false);
    first?.(false);
    expect(visit.isUnread("a")).toBe(true);
    const second = visit.observe("a");
    second?.(true);
    first?.(false);
    expect(visit.isUnread("a")).toBe(false);
    expect(visit.totalUnread).toBe(4);
    cleanup();
  });

  it("counts live offscreen arrivals and deletions against the visit baseline", () => {
    const { visit, data, cleanup } = createVisit();
    data.refs = [
      ...refs,
      { eventId: "f", replyId: "f", parentReplyId: null, createdAt: 60, sortPath: "f" },
    ];
    flushSync();
    expect(visit.totalUnread).toBe(6);
    data.refs = data.refs.filter((ref) => ref.replyId !== "c" && ref.parentReplyId !== "c");
    flushSync();
    expect(visit.totalUnread).toBe(4);
    expect(visit.isUnread("c")).toBe(false);
    expect(visit.isUnread("d")).toBe(false);
    cleanup();
  });

  it("keeps the earliest unread target while its arrow follows the reading position", () => {
    const { visit, data, cleanup } = createVisit({
      viewport: { first: { sortPath: "b" }, last: { sortPath: "c" } },
    });
    expect(visit.firstUnread?.replyId).toBe("a");
    expect(visit.unreadDirection).toBe("above");
    visit.observe("a")?.(true);
    expect(visit.firstUnread?.replyId).toBe("e");
    expect(visit.unreadDirection).toBe("above");
    data.viewport = { first: { sortPath: "a" }, last: { sortPath: "a" } };
    flushSync();
    expect(visit.firstUnread?.replyId).toBe("e");
    expect(visit.unreadDirection).toBe("below");
    expect(visit.totalUnread).toBe(4);
    data.viewport = null;
    flushSync();
    expect(visit.unreadDirection).toBeUndefined();
    expect(visit.firstUnread?.replyId).toBe("e");
    cleanup();
  });

  it("has no target or arrow when all replies are read", () => {
    const { visit, cleanup } = createVisit({ refs: [], viewportPosition: "before" });
    expect(visit.totalUnread).toBe(0);
    expect(visit.firstUnread).toBeUndefined();
    expect(visit.unreadDirection).toBeUndefined();
    cleanup();
  });
});
