import { describe, expect, it } from "vitest";
import {
  canStep,
  currentPath,
  PREVIEW_HISTORY_MAX_ENTRIES,
  pushPath,
  recordVisit,
  requestPath,
  startHistory,
  stepHistory,
} from "./previewHistory";

const start = startHistory({ previewId: "preview-1", requested: "/" });

const visitAll = (paths: ReadonlyArray<string>) =>
  paths.reduce((history, path) => recordVisit(history, { path, navigation: "push" }), start);

describe("preview history", () => {
  it("pushes new pages, ignores the page already shown, and drops forward pages on a push", () => {
    const visited = visitAll(["/a", "/a", "/b"]);

    expect(visited.entries).toStrictEqual(["/", "/a", "/b"]);
    expect(currentPath(visited)).toBe("/b");

    const branched = recordVisit(stepHistory(visited, -2), { path: "/c", navigation: "push" });

    expect(branched.entries).toStrictEqual(["/", "/c"]);
    expect(canStep(branched, 1)).toBe(false);
  });

  it("replaces the current page for a replace or reload", () => {
    const visited = visitAll(["/login"]);

    expect(recordVisit(visited, { path: "/home", navigation: "replace" }).entries).toStrictEqual([
      "/",
      "/home",
    ]);
    expect(recordVisit(visited, { path: "/x", navigation: "reload" }).index).toBe(1);
  });

  it("moves to a neighbouring page on traversal and replaces when the page is unknown", () => {
    const visited = visitAll(["/a", "/b"]);
    const back = recordVisit(visited, { path: "/a", navigation: "traverse" });

    expect(back.index).toBe(1);
    expect(recordVisit(back, { path: "/b", navigation: "traverse" }).index).toBe(2);
    expect(
      recordVisit(visitAll(["/a", "/"]), { path: "/", navigation: "traverse", delta: -2 }).index,
    ).toBe(0);
    expect(recordVisit(back, { path: "/z", navigation: "traverse" }).entries).toStrictEqual([
      "/",
      "/z",
      "/b",
    ]);
  });

  it("steps only within the recorded pages", () => {
    const visited = visitAll(["/a"]);

    expect(canStep(visited, -1)).toBe(true);
    expect(canStep(visited, 1)).toBe(false);
    expect(stepHistory(visited, 1)).toBe(visited);
    expect(currentPath(stepHistory(visited, -1))).toBe("/");
  });

  it("keeps the newest pages once the history is full", () => {
    const paths = Array.from({ length: PREVIEW_HISTORY_MAX_ENTRIES + 5 }, (_, n) => `/${n}`);
    const visited = paths.reduce(pushPath, start);

    expect(visited.entries).toHaveLength(PREVIEW_HISTORY_MAX_ENTRIES);
    expect(visited.entries.at(-1)).toBe(paths.at(-1));
    expect(visited.index).toBe(PREVIEW_HISTORY_MAX_ENTRIES - 1);
  });

  it("records a new request as a page the person can go back from", () => {
    const requested = requestPath(visitAll(["/a"]), "/checkout");

    expect(requested.requested).toBe("/checkout");
    expect(requested.entries).toStrictEqual(["/", "/a", "/checkout"]);
  });
});
