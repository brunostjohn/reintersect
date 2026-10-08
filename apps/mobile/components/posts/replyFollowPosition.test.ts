/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides these globals in the native test runtime.

import { loadedReplyTail, replyFollowPosition, shouldFollow } from "./replyFollowPosition";

const ROOT_A = "01AAAAAAAAAAAAAAAAAAAAAAAA";
const ROOT_B = "01BBBBBBBBBBBBBBBBBBBBBBBB";

const root = (id: string) => ({
  id: `event-${id}`,
  replyId: id,
  sortPath: id,
  reply: { repliesToId: null },
});
const child = (rootId: string, id: string) => ({
  id: `event-${id}`,
  replyId: id,
  sortPath: `${rootId}/${id}`,
  reply: { repliesToId: rootId },
});
const activity = (sortPath: string) => ({ id: `event-${sortPath}`, replyId: null, sortPath });

describe("loadedReplyTail", () => {
  const rows = [root(ROOT_A), child(ROOT_A, "a1"), child(ROOT_A, "a2"), root(ROOT_B)];

  it("finds the last loaded reply of a thread bounded by the next thread", () => {
    expect(loadedReplyTail({ rows, provenEnd: false, rootId: ROOT_A })?.replyId).toBe("a2");
  });

  it("skips the excluded reply", () => {
    expect(
      loadedReplyTail({ rows, provenEnd: false, rootId: ROOT_A, excludeId: "a2" })?.replyId,
    ).toBe("a1");
  });

  it("needs a proven end when the thread is the last loaded row", () => {
    expect(loadedReplyTail({ rows, provenEnd: false, rootId: ROOT_B })).toBeUndefined();
    expect(loadedReplyTail({ rows, provenEnd: true, rootId: ROOT_B })?.replyId).toBe(ROOT_B);
  });

  it("follows the post's last reply, ignoring activity rows, only at a proven end", () => {
    const withActivity = [...rows, activity("01CCCCCCCCCCCCCCCCCCCCCCCC")];
    expect(loadedReplyTail({ rows: withActivity, provenEnd: false, rootId: null })).toBeUndefined();
    expect(loadedReplyTail({ rows: withActivity, provenEnd: true, rootId: null })?.replyId).toBe(
      ROOT_B,
    );
  });

  it("returns nothing for a thread that is not loaded", () => {
    expect(loadedReplyTail({ rows, provenEnd: true, rootId: "missing" })).toBeUndefined();
  });
});

describe("replyFollowPosition", () => {
  const viewport = { offset: 1000, top: 1100, bottom: 1700, minOffset: -100, maxOffset: 5000 };

  it("reports a visible row and the offset that pins its end to the bottom", () => {
    expect(replyFollowPosition({ viewport, span: { start: 1500, end: 1600 } })).toEqual({
      nearby: true,
      offset: 900,
      visible: true,
    });
  });

  it("treats a row within one viewport of travel as nearby", () => {
    expect(replyFollowPosition({ viewport, span: { start: 2100, end: 2200 } })).toEqual({
      nearby: true,
      offset: 1500,
      visible: false,
    });
  });

  it("treats a row beyond one viewport of travel as distant", () => {
    expect(replyFollowPosition({ viewport, span: { start: 2400, end: 2500 } })).toEqual({
      nearby: false,
      offset: 1800,
      visible: false,
    });
  });

  it("counts a row taller than the viewport as visible while it covers it", () => {
    expect(replyFollowPosition({ viewport, span: { start: 900, end: 1900 } })?.visible).toBe(true);
  });

  it("clamps the offset to the scrollable range", () => {
    expect(
      replyFollowPosition({
        viewport: { ...viewport, maxOffset: 1200 },
        span: { start: 2400, end: 2500 },
      })?.offset,
    ).toBe(1200);
    expect(replyFollowPosition({ viewport, span: { start: 0, end: 10 } })?.offset).toBe(-100);
  });

  it("needs both a viewport and a span", () => {
    expect(
      replyFollowPosition({ viewport: undefined, span: { start: 0, end: 10 } }),
    ).toBeUndefined();
    expect(replyFollowPosition({ viewport, span: undefined })).toBeUndefined();
  });
});

describe("shouldFollow", () => {
  const destination = { key: "reply-2", sortPath: "02" };
  const idle = { followingKey: null, guardSortPath: undefined, waitingAfter: undefined };

  it("follows a new tail", () => {
    expect(shouldFollow({ ...idle, destination })).toBe(true);
  });

  it("does nothing while already following that tail", () => {
    expect(shouldFollow({ ...idle, destination, followingKey: "reply-2" })).toBe(false);
  });

  it("waits for a reply newer than the tail present when following was re-armed", () => {
    expect(shouldFollow({ ...idle, destination, waitingAfter: "02" })).toBe(false);
    expect(shouldFollow({ ...idle, destination, waitingAfter: "01" })).toBe(true);
  });

  it("never moves backwards from a sent reply", () => {
    expect(shouldFollow({ ...idle, destination, guardSortPath: "03" })).toBe(false);
    expect(shouldFollow({ ...idle, destination, guardSortPath: null })).toBe(false);
    expect(shouldFollow({ ...idle, destination, guardSortPath: "01" })).toBe(true);
  });
});
