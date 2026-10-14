import type { ViewConversationPage, ViewReplyPage, ViewReplyRow } from "./types";
import { formatReplyPermalinkHash } from "@reintersect/effect/schema/replyPermalink";
import { describe, expect, it } from "vitest";
import {
  anchorMissing,
  conversationRowId,
  conversationRun,
  edgeState,
  entryListTarget,
  eventLinks,
  flowWindow,
  hasVideoTokens,
  isPrepend,
  landingOffset,
  neighbourAt,
  replyBlockEdges,
  replyRowId,
  replyRun,
  rowInViewport,
} from "./viewerPages";
import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";
import {
  AARON_REPLY,
  DECIDED_SUMMARY as DECIDED,
  MARA_REPLY,
  NESTED_REPLIES,
  UNANSWERED_SUMMARY as QUESTION,
  RESOLVED_EVENT,
  LONG_PREVIEW_SUMMARY as UPGRADE,
} from "./viewerStoryFixtures";

const [, FIRST_SUBREPLY, SECOND_SUBREPLY] = NESTED_REPLIES;

const conversationPage = (
  items: ViewConversationPage["items"],
  cursors: Pick<ViewConversationPage, "newerCursor" | "olderCursor">,
) => ({ items, anchorId: null, resources: EMPTY_VIEWER_RESOURCES, ...cursors });

const replyPage = (
  items: ReadonlyArray<ViewReplyRow>,
  cursors: Pick<ViewReplyPage, "previousCursor" | "nextCursor">,
) => ({ items, anchorId: null, resources: EMPTY_VIEWER_RESOURCES, ...cursors });

describe("conversationRun", () => {
  it("flattens pages newest first and proves both ends from the cursors", () => {
    const run = conversationRun([
      conversationPage([DECIDED, UPGRADE], { newerCursor: null, olderCursor: "c1" }),
      conversationPage([QUESTION], { newerCursor: "c2", olderCursor: null }),
    ]);

    expect(run.rows.map(({ id }) => id)).toStrictEqual(["post_1", "post_2", "post_3"]);
    expect(run.provenStart).toBe(true);
    expect(run.provenEnd).toBe(true);
  });

  it("leaves an edge open while the outer page still has a cursor", () => {
    const run = conversationRun([
      conversationPage([UPGRADE], { newerCursor: "n", olderCursor: "o" }),
    ]);

    expect(run.provenStart).toBe(false);
    expect(run.provenEnd).toBe(false);
  });

  it("keeps the first copy of a conversation that moved between pages", () => {
    const run = conversationRun([
      conversationPage([UPGRADE, DECIDED], { newerCursor: null, olderCursor: "c1" }),
      conversationPage([DECIDED, QUESTION], { newerCursor: "c2", olderCursor: null }),
    ]);

    expect(run.rows.map(({ id }) => id)).toStrictEqual(["post_2", "post_1", "post_3"]);
  });

  it("treats no pages as a proven, empty run", () => {
    expect(conversationRun([])).toStrictEqual({ rows: [], provenStart: true, provenEnd: true });
  });
});

describe("replyRun", () => {
  it("flattens reply pages in sort order and reads the previous and next cursors", () => {
    const run = replyRun([
      replyPage([MARA_REPLY], { previousCursor: "p", nextCursor: "n1" }),
      replyPage(NESTED_REPLIES, { previousCursor: "n0", nextCursor: null }),
    ]);

    expect(run.rows.map(({ id }) => id)).toStrictEqual([
      "reply_1",
      "reply_2",
      "reply_2_a",
      "reply_2_b",
    ]);
    expect(run.provenStart).toBe(false);
    expect(run.provenEnd).toBe(true);
  });
});

describe("anchorMissing", () => {
  const found = replyPage([MARA_REPLY], { previousCursor: null, nextCursor: null });

  it("is false without a permalink", () => {
    expect(anchorMissing([found], null)).toBe(false);
  });

  it("is false when a page came back anchored on the permalink", () => {
    expect(anchorMissing([{ ...found, anchorId: "reply_1" }], "reply_1")).toBe(false);
  });

  it("is true when the head window came back instead", () => {
    expect(anchorMissing([found], "reply_gone")).toBe(true);
  });
});

describe("neighbourAt", () => {
  const rows = ["a", "b"];

  it("returns loaded neighbours inside the run", () => {
    expect(neighbourAt({ rows, provenStart: false, provenEnd: false }, 1)).toBe("b");
  });

  it("returns undefined past a proven edge and null past an open one", () => {
    expect(neighbourAt({ rows, provenStart: true, provenEnd: false }, -1)).toBeUndefined();
    expect(neighbourAt({ rows, provenStart: false, provenEnd: false }, -1)).toBeNull();
    expect(neighbourAt({ rows, provenStart: false, provenEnd: true }, 2)).toBeUndefined();
    expect(neighbourAt({ rows, provenStart: false, provenEnd: false }, 2)).toBeNull();
  });
});

describe("isPrepend", () => {
  const keyOf = (row: string) => row;

  it("detects rows added above the previous first row", () => {
    expect(isPrepend({ previous: ["c", "d"], next: ["a", "b", "c", "d"], keyOf })).toBe(true);
  });

  it("ignores appends, replacements and the first load", () => {
    expect(isPrepend({ previous: ["a"], next: ["a", "b"], keyOf })).toBe(false);
    expect(isPrepend({ previous: ["a"], next: ["x", "y"], keyOf })).toBe(false);
    expect(isPrepend({ previous: [], next: ["a"], keyOf })).toBe(false);
  });
});

describe("replyBlockEdges", () => {
  it("rounds the root's top and the last subreply's bottom", () => {
    if (!(FIRST_SUBREPLY && SECOND_SUBREPLY)) throw new Error("fixture missing");

    expect(
      replyBlockEdges({ row: AARON_REPLY, previous: MARA_REPLY, next: FIRST_SUBREPLY }),
    ).toStrictEqual({ start: true, end: false });
    expect(
      replyBlockEdges({ row: FIRST_SUBREPLY, previous: AARON_REPLY, next: SECOND_SUBREPLY }),
    ).toStrictEqual({ start: false, end: false });
    expect(
      replyBlockEdges({ row: SECOND_SUBREPLY, previous: FIRST_SUBREPLY, next: RESOLVED_EVENT }),
    ).toStrictEqual({ start: false, end: true });
  });

  it("closes a block at a proven list edge", () => {
    expect(
      replyBlockEdges({ row: AARON_REPLY, previous: undefined, next: undefined }),
    ).toStrictEqual({ start: true, end: true });
  });

  it("keeps the smaller variant next to an unloaded neighbour", () => {
    if (!SECOND_SUBREPLY) throw new Error("fixture missing");

    expect(replyBlockEdges({ row: SECOND_SUBREPLY, previous: null, next: null })).toStrictEqual({
      start: false,
      end: false,
    });
  });

  it("opens a block for a subreply whose root is outside the list", () => {
    if (!FIRST_SUBREPLY) throw new Error("fixture missing");

    expect(
      replyBlockEdges({ row: FIRST_SUBREPLY, previous: undefined, next: MARA_REPLY }),
    ).toStrictEqual({ start: true, end: true });
  });
});

describe("eventLinks", () => {
  it("links only to loaded event neighbours", () => {
    expect(eventLinks({ previous: RESOLVED_EVENT, next: MARA_REPLY })).toStrictEqual({
      linksToPrevious: true,
      linksToNext: false,
    });
    expect(eventLinks({ previous: null, next: undefined })).toStrictEqual({
      linksToPrevious: false,
      linksToNext: false,
    });
  });
});

describe("edgeState", () => {
  it("prefers fetching, then failed, then idle", () => {
    expect(edgeState({ fetching: true, failed: true })).toBe("fetching");
    expect(edgeState({ fetching: false, failed: true })).toBe("failed");
    expect(edgeState({ fetching: false, failed: false })).toBe("idle");
  });
});

describe("landingOffset", () => {
  const center = { key: "row", placement: "center" } as const;

  it("centres a row that fits the viewport", () => {
    expect(
      landingOffset({ target: center, start: 1000, size: 200, viewport: 800, max: 5000 }),
    ).toBe(700);
  });

  it("aligns the top of a row taller than the viewport", () => {
    expect(
      landingOffset({ target: center, start: 1000, size: 900, viewport: 800, max: 5000 }),
    ).toBe(984);
  });

  it("restores an offset within the anchor row", () => {
    expect(
      landingOffset({
        target: { key: "row", placement: "offset", offset: -120 },
        start: 1000,
        size: 300,
        viewport: 800,
        max: 5000,
      }),
    ).toBe(880);
  });

  it("clamps to the scrollable range", () => {
    expect(landingOffset({ target: center, start: 50, size: 100, viewport: 800, max: 5000 })).toBe(
      0,
    );
    expect(
      landingOffset({ target: center, start: 4900, size: 100, viewport: 800, max: 4500 }),
    ).toBe(4500);
  });
});

describe("landing on the end of a list", () => {
  const end = { key: "row", placement: "end" } as const;

  it("scrolls as far as the list goes, whatever the last row's size", () => {
    expect(landingOffset({ target: end, start: 4900, size: 100, viewport: 800, max: 4200 })).toBe(
      4200,
    );
    expect(landingOffset({ target: end, start: 0, size: 60, viewport: 800, max: 4200 })).toBe(4200);
  });

  it("stays at the top of a list shorter than its viewport", () => {
    expect(landingOffset({ target: end, start: 300, size: 60, viewport: 800, max: -440 })).toBe(0);
  });
});

describe("entryListTarget", () => {
  const rows = [{ id: "first" }, { id: "last" }];
  const keyOf = ({ id }: { readonly id: string }) => id;

  it("aims at the end of the last row for a list that opens on its newest row", () => {
    expect(entryListTarget({ rows, entry: "end", keyOf })).toStrictEqual({
      key: "last",
      placement: "end",
    });
  });

  it("aims nowhere for a list that opens at its start, and for an empty list", () => {
    expect(entryListTarget({ rows, entry: "start", keyOf })).toBeNull();
    expect(entryListTarget({ rows: [], entry: "end", keyOf })).toBeNull();
  });
});

describe("rowInViewport", () => {
  it("is true for a row that overlaps the viewport at all", () => {
    expect(rowInViewport({ start: 900, size: 200, offset: 400, viewport: 600 })).toBe(true);
    expect(rowInViewport({ start: 300, size: 200, offset: 400, viewport: 600 })).toBe(true);
  });

  it("is false for a row wholly above or below the viewport", () => {
    expect(rowInViewport({ start: 1000, size: 200, offset: 400, viewport: 600 })).toBe(false);
    expect(rowInViewport({ start: 200, size: 200, offset: 400, viewport: 600 })).toBe(false);
  });
});

describe("flowWindow", () => {
  it("renders every row of a run that fits the window", () => {
    expect(flowWindow({ count: 50, anchor: 40 })).toStrictEqual({ from: 0, to: 50 });
    expect(flowWindow({ count: 100, anchor: -1 })).toStrictEqual({ from: 0, to: 100 });
  });

  it("centres a long run's window on the anchor and clamps it to the run", () => {
    expect(flowWindow({ count: 400, anchor: 200 })).toStrictEqual({ from: 150, to: 250 });
    expect(flowWindow({ count: 400, anchor: 390 })).toStrictEqual({ from: 300, to: 400 });
    expect(flowWindow({ count: 400, anchor: -1 })).toStrictEqual({ from: 0, to: 100 });
  });
});

describe("row ids", () => {
  it("gives a reply or subreply row the id its permalink fragment names", () => {
    if (FIRST_SUBREPLY === undefined) throw new Error("fixture missing");

    expect(`#${replyRowId(MARA_REPLY)}`).toBe(formatReplyPermalinkHash({ replyId: MARA_REPLY.id }));
    expect(`#${replyRowId(FIRST_SUBREPLY)}`).toBe(
      formatReplyPermalinkHash({ replyId: FIRST_SUBREPLY.id }),
    );
  });

  it("keeps event and conversation rows out of the reply namespace", () => {
    expect(replyRowId(RESOLVED_EVENT)).toBe(`event-${RESOLVED_EVENT.id}`);
    expect(conversationRowId(DECIDED)).toBe(`post-${DECIDED.id}`);
  });
});

describe("hasVideoTokens", () => {
  it("is true only when a page carries signed video tokens", () => {
    const video = {
      status: "Ready" as const,
      playbackId: "playback",
      tokens: { playback: "p", thumbnail: "t", storyboard: "s" },
      expiresAt: 1_800_000_000,
      posterUrl: null,
      viewerPath: "/connect/conn/key/c/post_1",
    };

    expect(hasVideoTokens([EMPTY_VIEWER_RESOURCES])).toBe(false);
    expect(
      hasVideoTokens([{ ...EMPTY_VIEWER_RESOURCES, videos: { file: { ...video, tokens: null } } }]),
    ).toBe(false);
    expect(
      hasVideoTokens([
        EMPTY_VIEWER_RESOURCES,
        { ...EMPTY_VIEWER_RESOURCES, videos: { file: video } },
      ]),
    ).toBe(true);
  });
});
