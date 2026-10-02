import { describe, expect, it } from "vitest";
import { createUlid, deterministicUlid, sortPathDepth } from "#ulid";
import {
  TRANSCRIPT_FOOTER_ANCHOR,
  transcriptChildId,
  transcriptChildSortPath,
  transcriptItemId,
  transcriptSegmentKey,
} from "./keys.ts";

const MESSAGE_ID = "cmdofvr28000rslkayemretc8";
const PARENT_ID = "cmdofvr28000rslkayemretc9";
const PARENT_SORT_PATH = deterministicUlid(Date.UTC(2026, 0, 1), PARENT_ID);

describe("transcript child keys", () => {
  it("nests every child one level below its assistant event", () => {
    const sortPath = transcriptChildSortPath({
      parentSortPath: PARENT_SORT_PATH,
      messageId: MESSAGE_ID,
      anchor: 3,
    });

    expect(sortPath).toBe(`${PARENT_SORT_PATH}${deterministicUlid(3, MESSAGE_ID)}`);
    expect(sortPathDepth(sortPath)).toBe(1);
    expect(sortPathDepth(PARENT_SORT_PATH)).toBe(0);
  });

  it("orders children by anchor and puts the footer after every part", () => {
    const anchors = [0, 1, 2, 9, 10, 42, 1000, 99_999, TRANSCRIPT_FOOTER_ANCHOR];
    const sortPaths = anchors.map((anchor) =>
      transcriptChildSortPath({ parentSortPath: PARENT_SORT_PATH, messageId: MESSAGE_ID, anchor }),
    );

    expect([...sortPaths].reverse().sort()).toStrictEqual(sortPaths);
    expect(sortPaths.at(-1)).toBe(
      transcriptChildSortPath({
        parentSortPath: PARENT_SORT_PATH,
        messageId: MESSAGE_ID,
        anchor: TRANSCRIPT_FOOTER_ANCHOR,
      }),
    );
  });

  it("sorts the footer before any real-time ulid", () => {
    const footer = deterministicUlid(TRANSCRIPT_FOOTER_ANCHOR, MESSAGE_ID);

    expect(footer < createUlid(Date.UTC(2026, 0, 1))).toBe(true);
    expect(footer < createUlid(Date.UTC(2002, 0, 1))).toBe(true);
  });

  it("derives the child id from the parent id so a clamped parent sortPath cannot move it", () => {
    expect(transcriptChildId({ parentId: PARENT_ID, messageId: MESSAGE_ID, anchor: 4 })).toBe(
      `${PARENT_ID}${deterministicUlid(4, MESSAGE_ID)}`,
    );
  });
});

describe("transcript row keys", () => {
  it("keys segments and items by message", () => {
    expect(transcriptSegmentKey(MESSAGE_ID, 5)).toBe(`${MESSAGE_ID}:5`);
    expect(transcriptItemId(MESSAGE_ID, 12)).toBe(`${MESSAGE_ID}:12`);
  });
});
