/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import {
  albumGrid,
  albumLayout,
  crossDirection,
  docExcerpt,
  fileGridRows,
  isVideoView,
  singleAspect,
  singleFrame,
  videoFrame,
} from "./trayLayout";

jest.mock("@reintersect/tiptap/isomorphic", () => ({ VIDEO_MAX_HEIGHT: 540 }));

const ids = (count: number) => Array.from({ length: count }, (_, index) => `photo-${index + 1}`);

describe("albumLayout", () => {
  it("names the shape by the visible count and overflows past four", () => {
    expect(albumLayout(1)).toEqual({ shape: "single", visible: 1, overflow: 0 });
    expect(albumLayout(2)).toEqual({ shape: "pair", visible: 2, overflow: 0 });
    expect(albumLayout(3)).toEqual({ shape: "trio", visible: 3, overflow: 0 });
    expect(albumLayout(4)).toEqual({ shape: "quad", visible: 4, overflow: 0 });
    expect(albumLayout(6)).toEqual({ shape: "quad", visible: 4, overflow: 2 });
  });
});

describe("albumGrid", () => {
  const itemsOf = (grid: ReturnType<typeof albumGrid<string>>) =>
    grid.groups.map((group) => group.map(({ item }) => item));

  it("lays a pair out side by side at 2:1", () => {
    const grid = albumGrid(ids(2));

    expect(grid.direction).toBe("row");
    expect(grid.aspectRatio).toBe(2);
    expect(itemsOf(grid)).toEqual([["photo-1"], ["photo-2"]]);
  });

  it("gives the first photo of a trio the full left column at 3:2", () => {
    const grid = albumGrid(ids(3));

    expect(grid.direction).toBe("row");
    expect(grid.aspectRatio).toBe(3 / 2);
    expect(itemsOf(grid)).toEqual([["photo-1"], ["photo-2", "photo-3"]]);
  });

  it("stacks a quad as two rows in reading order", () => {
    const grid = albumGrid(ids(4));

    expect(grid.direction).toBe("column");
    expect(itemsOf(grid)).toEqual([
      ["photo-1", "photo-2"],
      ["photo-3", "photo-4"],
    ]);
  });

  it("puts the overflow count on the last visible tile only", () => {
    const grid = albumGrid(ids(6));
    const slots = grid.groups.flat();

    expect(slots.map(({ item }) => item)).toEqual(["photo-1", "photo-2", "photo-3", "photo-4"]);
    expect(slots.map(({ overflow }) => overflow)).toEqual([0, 0, 0, 2]);
    expect(slots.map(({ index }) => index)).toEqual([0, 1, 2, 3]);
  });

  it("returns no tiles for an empty album", () => {
    expect(albumGrid([]).groups.flat()).toEqual([]);
  });
});

describe("crossDirection", () => {
  it("flips between rows and columns", () => {
    expect(crossDirection("row")).toBe("column");
    expect(crossDirection("column")).toBe("row");
  });
});

describe("singleAspect", () => {
  it("clamps a single photo between 3:4 and 16:9", () => {
    expect(singleAspect({ width: 1000, height: 2000 })).toBe(3 / 4);
    expect(singleAspect({ width: 4000, height: 1000 })).toBe(16 / 9);
    expect(singleAspect({ width: 1200, height: 1200 })).toBe(1);
  });

  it("falls back to 4:3 without usable dimensions", () => {
    expect(singleAspect({})).toBe(4 / 3);
    expect(singleAspect({ width: 0, height: 600 })).toBe(4 / 3);
  });
});

describe("singleFrame", () => {
  it("caps the height at 320 by bounding the width", () => {
    expect(singleFrame({ width: 1200, height: 1200 })).toEqual({ aspectRatio: 1, maxWidth: 320 });
    expect(singleFrame({ width: 900, height: 2400 })).toEqual({
      aspectRatio: 3 / 4,
      maxWidth: 240,
    });
  });
});

describe("videoFrame", () => {
  it("keeps the video's own aspect and caps the frame width", () => {
    expect(videoFrame({ width: 1920, height: 1080 })).toEqual({
      aspectRatio: 1920 / 1080,
      maxWidth: 448,
    });
    expect(videoFrame({ width: 1080, height: 1920 })).toEqual({
      aspectRatio: 1080 / 1920,
      maxWidth: 304,
    });
  });

  it("falls back to 16:9 without dimensions", () => {
    expect(videoFrame({})).toEqual({ aspectRatio: 16 / 9, maxWidth: 448 });
  });
});

describe("fileGridRows", () => {
  it("places files two to a row and pads an odd tail with a spacer", () => {
    expect(fileGridRows(["a", "b", "c"])).toEqual([
      { cells: ["a", "b"], spacers: 0 },
      { cells: ["c"], spacers: 1 },
    ]);
    expect(fileGridRows([])).toEqual([]);
  });
});

describe("docExcerpt", () => {
  it("collapses whitespace in a short excerpt", () => {
    expect(docExcerpt("  one\n\ntwo   three ")).toEqual({
      text: "one two three",
      truncated: false,
    });
  });

  it("cuts a long excerpt at a word boundary and drops trailing punctuation", () => {
    const words = Array.from({ length: 60 }, (_, index) => `word${index},`).join(" ");
    const excerpt = docExcerpt(words);

    expect(excerpt.truncated).toBe(true);
    expect(excerpt.text.length).toBeLessThanOrEqual(200);
    expect(excerpt.text.endsWith(",")).toBe(false);
    expect(words.startsWith(excerpt.text)).toBe(true);
  });

  it("hard cuts text without spaces at 200 characters", () => {
    expect(docExcerpt("x".repeat(260))).toEqual({ text: "x".repeat(200), truncated: true });
  });
});

describe("isVideoView", () => {
  it("matches video mime types only", () => {
    expect(isVideoView({ mimeType: "video/quicktime" })).toBe(true);
    expect(isVideoView({ mimeType: "image/gif" })).toBe(false);
  });
});
