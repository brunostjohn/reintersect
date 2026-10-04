import { describe, expect, it } from "@effect/vitest";
import {
  aroundWindow,
  directionalWindow,
  ViewWindowRequest,
  viewWindowRequest,
  windowCursors,
} from "./viewWindow";

const encode = (row: number) => `c${row}`;

describe("connect view windows", () => {
  it("fills an around window from the longer side when the other runs out", () => {
    expect(
      aroundWindow({ anchor: 10, previous: [9], next: [11, 12, 13, 14, 15], limit: 5 }),
    ).toStrictEqual({ items: [9, 10, 11, 12, 13], hasPrevious: false, hasNext: true });
    expect(
      aroundWindow({ anchor: 10, previous: [9, 8, 7, 6, 5], next: [], limit: 5 }),
    ).toStrictEqual({
      items: [6, 7, 8, 9, 10],
      hasPrevious: true,
      hasNext: false,
    });
    expect(
      aroundWindow({ anchor: 10, previous: [9, 8, 7], next: [11, 12, 13], limit: 4 }),
    ).toStrictEqual({
      items: [9, 10, 11, 12],
      hasPrevious: true,
      hasNext: true,
    });
  });

  it("returns only the anchor at a limit of one", () => {
    const slice = aroundWindow({ anchor: 10, previous: [9], next: [11], limit: 1 });

    expect(slice).toStrictEqual({ items: [10], hasPrevious: true, hasNext: true });
    expect(windowCursors(slice, encode)).toStrictEqual({
      previousCursor: "c10",
      nextCursor: "c10",
    });
  });

  it("reverses a backward page into display order and drops cursors on empty pages", () => {
    const backward = directionalWindow({ rows: [5, 4, 3], limit: 2, direction: "backward" });

    expect(backward).toStrictEqual({ items: [4, 5], hasPrevious: true, hasNext: true });
    expect(windowCursors(backward, encode)).toStrictEqual({
      previousCursor: "c4",
      nextCursor: "c5",
    });
    expect(
      windowCursors(directionalWindow({ rows: [], limit: 2, direction: "forward" }), encode),
    ).toStrictEqual({ previousCursor: null, nextCursor: null });
  });

  it("reads around before a cursor and falls back to the head", () => {
    expect(viewWindowRequest({ around: "p1", cursor: "c1", direction: "forward" })).toStrictEqual(
      ViewWindowRequest.Around({ id: "p1" }),
    );
    expect(viewWindowRequest({ cursor: "c1", direction: "backward" })).toStrictEqual(
      ViewWindowRequest.From({ cursor: "c1", direction: "backward" }),
    );
    expect(viewWindowRequest({})).toStrictEqual(ViewWindowRequest.Head());
  });
});
