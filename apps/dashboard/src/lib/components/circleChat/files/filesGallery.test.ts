import type { GalleryItem, GalleryLayout, JustifiedRow } from "./filesGallery";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { galleryLayout } from "./filesGallery";

const LAYOUT = { width: 400, targetHeight: 140, gap: 4 } as const;

const photo = (key: string, aspect = 1, group = "day:today"): GalleryItem => ({
  key,
  group,
  aspect,
});

const file = (key: string, group = "day:today"): GalleryItem => ({ key, group, aspect: null });

const SQUARES = Array.map(Array.range(1, 9), (index) => photo(`p${index}`));

interface LayOptions {
  readonly items: ReadonlyArray<GalleryItem>;
  readonly previous?: GalleryLayout | null;
  readonly provenEnd?: boolean;
  readonly width?: number;
  readonly targetHeight?: number;
}

const lay = ({ items, previous = null, provenEnd = true, ...size }: LayOptions) =>
  galleryLayout({ ...LAYOUT, ...size, items, previous, provenEnd });

const ids = (rows: ReadonlyArray<JustifiedRow>) =>
  Array.map(rows, ({ tiles }) => Array.map(tiles, ({ id }) => id));

const gapBelow = (layout: GalleryLayout, key: string) => {
  const placement = layout.placements.get(key);
  const sliced = Array.reduce(
    placement?.row.tiles ?? [],
    0,
    (sum, { id }) => sum + (layout.placements.get(id)?.slice ?? 0),
  );

  return sliced - (placement?.height ?? 0);
};

describe("justified rows", () => {
  it("fills each row edge to edge at or under the target height", () => {
    const { rows } = lay({
      items: [photo("a", 1.5), photo("b", 1), photo("c", 1.5), photo("d", 1.5), photo("e", 1.5)],
      width: 600,
      targetHeight: 200,
    });

    expect(rows).toHaveLength(2);

    for (const row of rows) {
      const used =
        row.tiles.reduce((sum, { width }) => sum + width, 0) + 4 * (row.tiles.length - 1);

      expect(row.complete).toBe(true);
      expect(row.height).toBeLessThanOrEqual(200);
      expect(used).toBeCloseTo(600);
    }
  });

  it("leaves the last row at the target height without stretching it", () => {
    const { rows } = lay({
      items: [photo("a", 2.2), photo("b", 2.2), photo("c", 1)],
      targetHeight: 180,
    });
    const last = rows.at(-1);

    expect(last).toMatchObject({ complete: false, height: 180 });
    expect(last?.tiles).toEqual([{ id: "c", width: 180 }]);
  });

  it("lays out nothing before the list has a width", () => {
    const layout = lay({ items: SQUARES, width: 0 });

    expect(layout.rows).toEqual([]);
    expect(layout.placements.size).toBe(0);
  });
});

describe("stable rows", () => {
  const first = lay({ items: SQUARES.slice(0, 7), provenEnd: false });

  it("lays a fresh run out forward, leaving the short row at the end", () => {
    expect(ids(first.rows)).toEqual([["p1", "p2", "p3"], ["p4", "p5", "p6"], ["p7"]]);
    expect(Array.map(first.rows, ({ complete }) => complete)).toEqual([true, true, false]);
  });

  it("keeps every full row when a page lands below and only lays out the edge again", () => {
    const next = lay({ items: SQUARES, previous: first });

    expect(ids(next.rows)).toEqual([
      ["p1", "p2", "p3"],
      ["p4", "p5", "p6"],
      ["p7", "p8", "p9"],
    ]);
    expect(next.rows[0]).toBe(first.rows[0]);
    expect(next.rows[1]).toBe(first.rows[1]);
    expect(next.placements.get("p2")).toBe(first.placements.get("p2"));
  });

  it("keeps every full row when a photo arrives above and leaves the short row at the top", () => {
    const full = lay({ items: SQUARES.slice(0, 6) });
    const next = lay({ items: [photo("new"), ...SQUARES.slice(0, 6)], previous: full });

    expect(ids(next.rows)).toEqual([["new"], ["p1", "p2", "p3"], ["p4", "p5", "p6"]]);
    expect(next.rows[0]?.complete).toBe(false);
    expect(next.rows[1]).toBe(full.rows[0]);
    expect(next.rows[2]).toBe(full.rows[1]);
  });

  it("keeps the longest unbroken stretch of rows when a photo is deleted", () => {
    const full = lay({ items: SQUARES });
    const next = lay({
      items: Array.filter(SQUARES, ({ key }) => key !== "p2"),
      previous: full,
    });

    expect(ids(next.rows)).toEqual([
      ["p1", "p3"],
      ["p4", "p5", "p6"],
      ["p7", "p8", "p9"],
    ]);
    expect(next.rows[1]).toBe(full.rows[1]);
    expect(next.rows[2]).toBe(full.rows[2]);
  });

  it("lays a row out again when one of its photos changes shape", () => {
    const full = lay({ items: SQUARES.slice(0, 6) });
    const next = lay({ items: [photo("p1", 2), ...SQUARES.slice(1, 6)], previous: full });

    expect(next.rows[0]).not.toBe(full.rows[0]);
    expect(ids(next.rows)[0]).toEqual(["p1", "p2", "p3"]);
    expect(next.rows[1]).toBe(full.rows[1]);
  });

  it("starts over at a new width", () => {
    const wider = lay({ items: SQUARES.slice(0, 6), previous: first, width: 800 });

    expect(wider.rows[0]).not.toBe(first.rows[0]);
    expect(ids(wider.rows)[0]).toHaveLength(6);
  });
});

describe("gallery placements", () => {
  const ITEMS = [
    photo("a"),
    photo("b"),
    photo("c"),
    file("plan"),
    photo("d"),
    photo("e", 1, "day:yesterday"),
    photo("f", 1, "day:yesterday"),
  ];

  const layout = lay({ items: ITEMS });

  it("breaks rows at files and at group boundaries", () => {
    expect(ids(layout.rows)).toEqual([["a", "b", "c"], ["d"], ["e", "f"]]);
    expect(layout.placements.has("plan")).toBe(false);
  });

  it("slices each row's height across its photos and marks the first as the row's head", () => {
    const row = Array.map(["a", "b", "c"], (key) => layout.placements.get(key));

    expect(Array.map(row, (placement) => placement?.head)).toEqual([true, false, false]);
    expect(Array.every(row, (placement) => placement?.row === row[0]?.row)).toBe(true);
    expect(Array.every(row, (placement) => (placement?.slice ?? 0) > 0)).toBe(true);
  });

  it("spaces a row from a file in its group but not from the next group or the end", () => {
    expect(gapBelow(layout, "a")).toBe(4);
    expect(gapBelow(layout, "d")).toBe(0);
    expect(gapBelow(layout, "e")).toBe(0);
  });

  it("spaces the last row while more photos may still load below it", () => {
    expect(gapBelow(lay({ items: ITEMS, provenEnd: false }), "e")).toBe(4);
  });

  it("hands back the same placements for rows that didn't move", () => {
    const next = lay({ items: [...ITEMS, photo("g", 1, "day:yesterday")], previous: layout });

    expect(next.placements.get("a")).toBe(layout.placements.get("a"));
    expect(next.placements.get("c")).toBe(layout.placements.get("c"));
  });
});
