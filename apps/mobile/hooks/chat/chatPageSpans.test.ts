/// <reference types="jest" />

import type { ResultType } from "@reintersect/database/zero";
import type { ChatPageRef, ChatPageRole, ChatPageSpan } from "./chatPageSpans";
import { Option } from "effect";
import {
  ascendingRows,
  bridgeEdge,
  chainEdge,
  spansEndProven,
  spansStartProven,
  staleAnchors,
} from "./chatPageSpans";

const LIMIT = 3;

const keyOf = (row: string) => row;

interface SpanOverrides {
  resultType?: ResultType;
  frozen?: boolean;
  parent?: string | null;
  anchor?: string | null;
}

const span = (
  id: string,
  role: ChatPageRole,
  rows: string[],
  { resultType = "complete", frozen = false, parent = null, anchor = null }: SpanOverrides = {},
): ChatPageSpan<string> => {
  const ref: ChatPageRef = { id, role, parent, anchor };
  return { ref, rows, resultType, frozen };
};

const edgeRow = (edge: Option.Option<{ row: string }>) =>
  Option.getOrUndefined(Option.map(edge, ({ row }) => row));

describe("ascendingRows", () => {
  it("reverses backward pages and keeps forward pages", () => {
    expect(ascendingRows("older", ["c", "b", "a"])).toEqual(["a", "b", "c"]);
    expect(ascendingRows("head", ["c", "b"])).toEqual(["b", "c"]);
    expect(ascendingRows("newer", ["a", "b"])).toEqual(["a", "b"]);
  });
});

describe("start proof", () => {
  it("proves the start from a short complete outermost older page", () => {
    expect(spansStartProven({ spans: [span("o", "older", ["a"])], limit: LIMIT })).toBe(true);
    expect(spansStartProven({ spans: [span("o", "older", ["a", "b", "c"])], limit: LIMIT })).toBe(
      false,
    );
  });

  it("proves the start from a short complete head", () => {
    expect(spansStartProven({ spans: [span("h", "head", ["a", "b"])], limit: LIMIT })).toBe(true);
    expect(spansStartProven({ spans: [span("h", "head", [])], limit: LIMIT })).toBe(true);
  });

  it("never proves the start from a cached page", () => {
    expect(
      spansStartProven({
        spans: [span("o", "older", ["a"], { resultType: "unknown" })],
        limit: LIMIT,
      }),
    ).toBe(false);
    expect(
      spansStartProven({ spans: [span("h", "head", [], { resultType: "unknown" })], limit: LIMIT }),
    ).toBe(false);
  });

  it("never proves the start from a forward page left first by a trim", () => {
    expect(spansStartProven({ spans: [span("n", "newer", ["a"])], limit: LIMIT })).toBe(false);
  });
});

describe("end proof", () => {
  it("treats the live head as the end by construction", () => {
    expect(
      spansEndProven({
        spans: [span("h", "head", ["a", "b", "c"], { resultType: "unknown" })],
        limit: LIMIT,
      }),
    ).toBe(true);
  });

  it("proves the end from a short complete page in the trailing forward run", () => {
    const spans = [
      span("n0", "newer", ["d", "e"]),
      span("n1", "newer", [], { resultType: "unknown" }),
    ];

    expect(spansEndProven({ spans, limit: LIMIT })).toBe(true);
  });

  it("never proves the end from a cached or frozen page", () => {
    expect(
      spansEndProven({
        spans: [span("n", "newer", ["d"], { resultType: "unknown" })],
        limit: LIMIT,
      }),
    ).toBe(false);
    expect(
      spansEndProven({ spans: [span("n", "newer", ["d"], { frozen: true })], limit: LIMIT }),
    ).toBe(false);
  });

  it("loses the end once the head is trimmed away", () => {
    expect(spansEndProven({ spans: [span("o", "older", ["a"])], limit: LIMIT })).toBe(false);
  });
});

describe("chainEdge", () => {
  it("chains older history from a full cached page", () => {
    const spans = [span("o", "older", ["a", "b", "c"], { resultType: "unknown" })];

    expect(edgeRow(chainEdge({ spans, limit: LIMIT, direction: "older" }))).toBe("a");
  });

  it("waits on a cached page that is not full yet", () => {
    const spans = [span("o", "older", ["b", "c"], { resultType: "unknown" })];

    expect(edgeRow(chainEdge({ spans, limit: LIMIT, direction: "older" }))).toBeUndefined();
  });

  it("grows newer from half a page and never past the head", () => {
    expect(
      edgeRow(chainEdge({ spans: [span("n", "newer", ["d", "e"])], limit: 4, direction: "newer" })),
    ).toBe("e");
    expect(
      edgeRow(
        chainEdge({
          spans: [span("h", "head", ["a", "b", "c"])],
          limit: LIMIT,
          direction: "newer",
        }),
      ),
    ).toBeUndefined();
  });

  it("pins older growth to the oldest row of a full head", () => {
    const spans = [span("h", "head", ["a", "b", "c"])];

    expect(chainEdge({ spans, limit: LIMIT, direction: "older" })).toEqual(
      Option.some({ ref: spans[0]?.ref, row: "a" }),
    );
  });

  it("grows across directions from any row after a trim", () => {
    expect(
      edgeRow(chainEdge({ spans: [span("n", "newer", ["d"])], limit: LIMIT, direction: "older" })),
    ).toBe("d");
    expect(
      edgeRow(chainEdge({ spans: [span("o", "older", ["c"])], limit: LIMIT, direction: "newer" })),
    ).toBe("c");
  });
});

describe("staleAnchors", () => {
  it("re-anchors a chained page when its parent completes without the anchor row", () => {
    const spans = [
      span("o1", "older", ["e", "f", "g"], { parent: "o0", anchor: "h" }),
      span("o0", "older", ["i", "j", "k"]),
    ];

    expect(staleAnchors({ spans, keyOf }).map(({ ref, row }) => [ref.id, row])).toEqual([
      ["o1", "i"],
    ]);
  });

  it("leaves pages alone while the parent still syncs or holds the anchor", () => {
    const syncing = [
      span("o1", "older", ["e"], { parent: "o0", anchor: "h" }),
      span("o0", "older", ["i", "j", "k"], { resultType: "unknown" }),
    ];
    const held = [
      span("n0", "newer", ["d", "e", "f"]),
      span("n1", "newer", ["g"], { parent: "n0", anchor: "f" }),
    ];

    expect(staleAnchors({ spans: syncing, keyOf })).toEqual([]);
    expect(staleAnchors({ spans: held, keyOf })).toEqual([]);
  });

  it("never re-anchors on the sliding head", () => {
    const spans = [
      span("o1", "older", ["a", "b", "c"], { parent: "h", anchor: "c" }),
      span("h", "head", ["d", "e", "f"]),
    ];

    expect(staleAnchors({ spans, keyOf })).toEqual([]);
  });
});

describe("bridgeEdge", () => {
  it("does nothing while the head still holds the pinned row", () => {
    const spans = [
      span("o1", "older", ["a", "b", "c"], { parent: "h", anchor: "c" }),
      span("h", "head", ["c", "d", "e"]),
    ];

    expect(bridgeEdge({ spans, limit: LIMIT, keyOf })).toEqual(Option.none());
  });

  it("bridges from the pinned page once the head slides past it", () => {
    const spans = [
      span("o1", "older", ["a", "b", "c"], { parent: "h", anchor: "c" }),
      span("h", "head", ["f", "g", "h"]),
    ];

    expect(edgeRow(bridgeEdge({ spans, limit: LIMIT, keyOf }))).toBe("c");
  });

  it("chains the bridge until it reaches the head", () => {
    const short = [
      span("o1", "older", ["a", "b", "c"], { parent: "h", anchor: "c" }),
      span("b0", "newer", ["d", "e", "f"], { parent: "o1", anchor: "c" }),
      span("h", "head", ["j", "k", "l"]),
    ];
    const met = [
      span("o1", "older", ["a", "b", "c"], { parent: "h", anchor: "c" }),
      span("b0", "newer", ["d", "e", "f"], { parent: "o1", anchor: "c" }),
      span("h", "head", ["f", "g", "h"]),
    ];

    expect(edgeRow(bridgeEdge({ spans: short, limit: LIMIT, keyOf }))).toBe("f");
    expect(bridgeEdge({ spans: met, limit: LIMIT, keyOf })).toEqual(Option.none());
  });

  it("never bridges a head that holds the whole history", () => {
    const spans = [
      span("o1", "older", ["a"], { parent: "h", anchor: "a" }),
      span("h", "head", ["c"]),
    ];

    expect(bridgeEdge({ spans, limit: LIMIT, keyOf })).toEqual(Option.none());
  });
});
