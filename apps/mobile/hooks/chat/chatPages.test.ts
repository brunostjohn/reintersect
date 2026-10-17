/// <reference types="jest" />

import type { ResultType } from "@reintersect/database/zero";
import type { ChatPageState } from "./types";
import {
  growthThreshold,
  isPageUsable,
  isSeedUsable,
  newerArgs,
  OPEN_TIMEOUT_MS,
  olderArgs,
} from "./chatPages";

const page = (rows: string[], resultType: ResultType = "complete"): ChatPageState<string> => ({
  rows,
  resultType,
  openedAt: 0,
  frozen: false,
});

describe("page args", () => {
  it("only marks the older page inclusive when asked", () => {
    expect(olderArgs({ cursor: { id: "b" }, limit: 3 })).toEqual({
      dir: "backward",
      limit: 3,
      start: { id: "b" },
    });
    expect(olderArgs({ cursor: { id: "b" }, limit: 3, inclusive: true })).toEqual({
      dir: "backward",
      limit: 3,
      start: { id: "b" },
      inclusive: true,
    });
    expect(newerArgs({ cursor: null, limit: 3 })).toEqual({
      dir: "forward",
      limit: 3,
      start: null,
    });
  });
});

describe("growth", () => {
  it("needs a full page to grow older and half a page to grow newer", () => {
    expect(growthThreshold("older", 100)).toBe(100);
    expect(growthThreshold("newer", 100)).toBe(50);
    expect(growthThreshold("newer", 5)).toBe(3);
  });
});

describe("usability", () => {
  it("renders a cached page with rows at once", () => {
    expect(isPageUsable({ page: page(["a"], "unknown"), now: 0 })).toBe(true);
    expect(isPageUsable({ page: page(["c", "b", "a"], "unknown"), now: 0 })).toBe(true);
  });

  it("waits on an empty cached page, because empty is only proven by the server", () => {
    expect(isPageUsable({ page: page([], "unknown"), now: 0 })).toBe(false);
    expect(isPageUsable({ page: page([]), now: 0 })).toBe(true);
  });

  it("caps the wait for a cold, rowless page", () => {
    expect(isPageUsable({ page: page([], "unknown"), now: OPEN_TIMEOUT_MS })).toBe(true);
    expect(isPageUsable({ page: undefined, now: OPEN_TIMEOUT_MS })).toBe(false);
  });

  it("waits on cached rows until they hold the landing row", () => {
    const holdsLanding = (rows: readonly string[]) => rows.includes("b");

    expect(isPageUsable({ page: page(["c", "d"], "unknown"), now: 0, holdsLanding })).toBe(false);
    expect(isPageUsable({ page: page(["b", "c"], "unknown"), now: 0, holdsLanding })).toBe(true);
    expect(isPageUsable({ page: page(["c", "d"]), now: 0, holdsLanding })).toBe(true);
    expect(
      isPageUsable({ page: page(["c", "d"], "unknown"), now: OPEN_TIMEOUT_MS, holdsLanding }),
    ).toBe(true);
  });

  it("opens from a cached seed without a patience delay", () => {
    expect(isSeedUsable(page(["a"], "unknown"))).toBe(true);
    expect(isSeedUsable(page([], "unknown"))).toBe(false);
    expect(isSeedUsable(page([], "error"))).toBe(false);
    expect(isSeedUsable(page([]))).toBe(true);
  });
});
