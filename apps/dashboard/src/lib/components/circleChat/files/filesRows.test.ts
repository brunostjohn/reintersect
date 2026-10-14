import type { FileItem, FileSource } from "./filesModel";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { memberRow } from "$lib/story/chatPlayground/chatRowFixtures";
import { filesGroupOf } from "./filesGroups";
import { fileItem } from "./filesModel";
import {
  continuesGroup,
  fileEstimate,
  filesItemSize,
  headingEstimate,
  mediaTargetHeight,
  rowEstimates,
} from "./filesRows";

const CONTEXT = { viewerId: "member-theo", teamSlug: "launch" };

const NOW = new Date(2026, 9, 10, 15, 0).getTime();

const HOUR_MS = 60 * 60 * 1000;

const DAY_MS = 24 * HOUR_MS;

interface FileOptions {
  readonly id: string;
  readonly mimeType?: string;
  readonly ago: number;
}

const file = ({ id, mimeType = "application/pdf", ago }: FileOptions): FileItem => {
  const source: FileSource = {
    id,
    fileName: `${id}.${mimeType === "application/pdf" ? "pdf" : "png"}`,
    mimeType,
    fileSize: 2048,
    objectUrl: `uploads/${id}`,
    width: 1600,
    height: 1200,
    blurhash: null,
    pageCount: null,
    renderedPageCount: 0,
    imageAnimated: null,
    createdAt: NOW - ago,
    memberId: "member-ada",
    member: memberRow({ id: "ada", name: "Ada Okafor", kind: "member" }),
    comment: { id: `comment-${id}`, postId: null },
  };

  return fileItem(source, CONTEXT);
};

const ITEMS = [
  file({ id: "sunrise", mimeType: "image/png", ago: HOUR_MS }),
  file({ id: "plan", ago: 4 * HOUR_MS }),
  file({ id: "dusk", mimeType: "image/png", ago: DAY_MS }),
  file({ id: "cove", mimeType: "image/png", ago: DAY_MS + HOUR_MS }),
];

const ROWS = Array.map(ITEMS, (item) => ({
  key: item.id,
  item,
  group: filesGroupOf(item, { grouping: "date", now: NOW }),
}));

const estimatesFor = (edges: { readonly provenStart: boolean; readonly provenEnd: boolean }) =>
  rowEstimates({
    rows: ROWS,
    ...edges,
    sizeOf: (item, spaced) =>
      fileEstimate({ item, mediaHeight: 120, spaced, slice: item.id === "cove" ? 40 : undefined }),
  });

describe("mediaTargetHeight", () => {
  it("uses shorter tiles in narrow lists and among all files", () => {
    expect(mediaTargetHeight({ width: 900, strip: false })).toBe(184);
    expect(mediaTargetHeight({ width: 360, strip: false })).toBe(120);
    expect(mediaTargetHeight({ width: 900, strip: true })).toBe(112);
    expect(mediaTargetHeight({ width: 360, strip: true })).toBe(88);
  });
});

describe("filesItemSize", () => {
  it("prices a gallery photo at its share of a row and a file at a file row", () => {
    expect(filesItemSize("media")).toBe(36);
    expect(filesItemSize("all")).toBe(56);
    expect(filesItemSize("pdf")).toBe(56);
  });
});

describe("headingEstimate", () => {
  it("prices a heading only where a group starts, with a gap above all but the first", () => {
    expect(headingEstimate({ starts: true, first: true })).toBe(36);
    expect(headingEstimate({ starts: true, first: false })).toBe(48);
    expect(headingEstimate({ starts: false, first: false })).toBe(0);
  });
});

describe("continuesGroup", () => {
  const today = { key: "day:today", heading: { kind: "day", day: "today" } } as const;
  const week = { key: "day:week", heading: { kind: "day", day: "week" } } as const;

  it("spaces a tile from the next row of its group or from rows not loaded yet", () => {
    expect(continuesGroup(today, today)).toBe(true);
    expect(continuesGroup(today, null)).toBe(true);
    expect(continuesGroup(today, week)).toBe(false);
    expect(continuesGroup(today, undefined)).toBe(false);
  });
});

describe("rowEstimates", () => {
  it("adds the heading to each group's first row and spaces tiles inside a group", () => {
    expect(Object.fromEntries(estimatesFor({ provenStart: true, provenEnd: true }))).toStrictEqual({
      sunrise: 36 + 124,
      plan: 56,
      dusk: 48 + 124,
      cove: 40,
    });
  });

  it("takes a gallery photo's slice of its row as it is", () => {
    expect(estimatesFor({ provenStart: true, provenEnd: true }).get("cove")).toBe(40);
  });

  it("leaves headings and gaps alone at edges that haven't loaded yet", () => {
    expect(
      Object.fromEntries(estimatesFor({ provenStart: false, provenEnd: false })),
    ).toStrictEqual({
      sunrise: 124,
      plan: 56,
      dusk: 48 + 124,
      cove: 40,
    });
  });
});
