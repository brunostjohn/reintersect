import type { GalleryItem } from "./filesGallery";
import type { FilesSections } from "./filesSectionGalleries";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { filesSections } from "./filesSectionGalleries";

const LAYOUT = { width: 400, targetHeight: 112, gap: 4 } as const;

const photo = (key: string, group = "day:today"): GalleryItem => ({ key, group, aspect: 1 });

const file = (key: string, group = "day:today"): GalleryItem => ({ key, group, aspect: null });

interface SectionOptions {
  readonly items: ReadonlyArray<GalleryItem>;
  readonly previous?: FilesSections | null;
  readonly provenEnd?: boolean;
  readonly width?: number;
}

const sections = ({ items, previous = null, provenEnd = true, width }: SectionOptions) =>
  filesSections({
    ...LAYOUT,
    ...(width === undefined ? {} : { width }),
    items,
    previous,
    provenEnd,
  });

const galleryIds = (result: FilesSections, host: string) =>
  Array.map(result.galleries.get(host)?.rows ?? [], ({ tiles }) =>
    Array.map(tiles, ({ id }) => id),
  );

const MIXED_DAY = [
  file("plan"),
  photo("a"),
  photo("b"),
  file("deck"),
  photo("c"),
  photo("d", "day:yesterday"),
  file("notes", "day:yesterday"),
];

describe("filesSections", () => {
  const mixed = sections({ items: MIXED_DAY });

  it("gathers each day's photos into a gallery on the day's first row", () => {
    expect([...mixed.galleries.keys()]).toEqual(["plan", "d"]);
    expect(galleryIds(mixed, "plan").flat()).toEqual(["a", "b", "c"]);
    expect(galleryIds(mixed, "d").flat()).toEqual(["d"]);
  });

  it("hides every photo but never a day's first row", () => {
    expect([...mixed.hidden]).toEqual(["a", "b", "c"]);
    expect(mixed.hidden.has("plan")).toBe(false);
    expect(mixed.hidden.has("d")).toBe(false);
  });

  it("puts a day of only photos on its first photo", () => {
    const photoDay = sections({ items: [photo("x"), photo("y"), photo("z")] });

    expect([...photoDay.galleries.keys()]).toEqual(["x"]);
    expect([...photoDay.hidden]).toEqual(["y", "z"]);
    expect(galleryIds(photoDay, "x")).toEqual([["x", "y", "z"]]);
  });

  it("leaves a day without photos alone", () => {
    const files = sections({ items: [file("plan"), file("deck")] });

    expect(files.galleries.size).toBe(0);
    expect(files.hidden.size).toBe(0);
  });

  it("measures the gallery, with a gap above the day's files", () => {
    const today = mixed.galleries.get("plan");
    const yesterday = mixed.galleries.get("d");

    expect(today?.spaced).toBe(true);
    expect(today?.height).toBe(
      Array.reduce(today?.rows ?? [], 0, (sum, row) => sum + Math.round(row.height)) + 4,
    );
    expect(yesterday?.spaced).toBe(true);
    expect(sections({ items: [photo("x")] }).galleries.get("x")?.spaced).toBe(false);
  });

  it("keeps room for the gallery before the list has a width", () => {
    const narrow = sections({ items: [photo("x"), photo("y")], width: 0 });

    expect(narrow.galleries.get("x")).toMatchObject({ rows: [], height: 112, spaced: false });
  });
});

describe("filesSections across pages", () => {
  const PAGE_ONE = [file("plan"), ...Array.map(Array.range(1, 7), (index) => photo(`p${index}`))];
  const PAGE_TWO = Array.map(Array.range(8, 10), (index) => photo(`p${index}`));
  const first = sections({ items: PAGE_ONE, provenEnd: false });

  it("keeps the day's first row when the next page brings more of its photos", () => {
    const next = sections({ items: [...PAGE_ONE, ...PAGE_TWO], previous: first });

    expect([...next.galleries.keys()]).toEqual(["plan"]);
    expect(next.hidden.has("plan")).toBe(false);
    expect(galleryIds(next, "plan").flat()).toEqual([
      "p1",
      "p2",
      "p3",
      "p4",
      "p5",
      "p6",
      "p7",
      "p8",
      "p9",
      "p10",
    ]);
  });

  it("keeps the gallery rows already laid out and only lays out the tail again", () => {
    const next = sections({ items: [...PAGE_ONE, ...PAGE_TWO], previous: first });
    const before = first.galleries.get("plan")?.rows ?? [];
    const after = next.galleries.get("plan")?.rows ?? [];

    expect(Array.map(before, ({ tiles }) => tiles.length)).toEqual([4, 3]);
    expect(Array.map(after, ({ tiles }) => tiles.length)).toEqual([4, 4, 2]);
    expect(after[0]).toBe(before[0]);
    expect(after[1]).not.toBe(before[1]);
  });

  it("hands back the same gallery when nothing about it changed", () => {
    const again = sections({ items: PAGE_ONE, previous: first, provenEnd: false });

    expect(again.galleries.get("plan")).toBe(first.galleries.get("plan"));
  });

  it("moves the gallery to a newer row that lands at the top of the day", () => {
    const next = sections({ items: [photo("new"), ...PAGE_ONE], previous: first });

    expect([...next.galleries.keys()]).toEqual(["new"]);
    expect(next.hidden.has("new")).toBe(false);
    expect(next.hidden.has("plan")).toBe(false);
  });
});
