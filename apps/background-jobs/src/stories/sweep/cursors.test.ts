import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { nextFeedCursor } from "./cursors.ts";

const HORIZON = 10_000;

describe("nextFeedCursor", () => {
  it("keeps paging from the last row while the page is full and behind the horizon", () => {
    expect(
      nextFeedCursor({
        after: Option.none(),
        page: { cursor: Option.some({ at: 9000, id: "b" }), done: false },
        horizonMs: HORIZON,
      }),
    ).toStrictEqual({ cursor: { at: 9000, id: "b" }, stop: false });
  });

  it("parks at the horizon when a full page reaches rows that may still be committing", () => {
    expect(
      nextFeedCursor({
        after: Option.some({ at: 8000, id: "a" }),
        page: { cursor: Option.some({ at: 12_000, id: "z" }), done: false },
        horizonMs: HORIZON,
      }),
    ).toStrictEqual({ cursor: { at: HORIZON, id: "" }, stop: true });
  });

  it("moves an exhausted feed to the horizon even when it held no rows", () => {
    expect(
      nextFeedCursor({
        after: Option.none(),
        page: { cursor: Option.none(), done: true },
        horizonMs: HORIZON,
      }),
    ).toStrictEqual({ cursor: { at: HORIZON, id: "" }, stop: true });
  });

  it("never moves a cursor backwards", () => {
    expect(
      nextFeedCursor({
        after: Option.some({ at: 11_000, id: "c" }),
        page: { cursor: Option.some({ at: 11_000, id: "c" }), done: true },
        horizonMs: HORIZON,
      }),
    ).toStrictEqual({ cursor: { at: 11_000, id: "c" }, stop: true });
  });
});
