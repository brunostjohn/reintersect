import type { GalleryItem, GalleryLayout, JustifiedRow } from "./filesGallery";
import { Array, Option, pipe } from "effect";
import { galleryLayout } from "./filesGallery";

export interface SectionGallery {
  readonly rows: ReadonlyArray<JustifiedRow>;
  readonly height: number;
  readonly spaced: boolean;
}

export interface FilesSections {
  readonly hidden: ReadonlySet<string>;
  readonly galleries: ReadonlyMap<string, SectionGallery>;
  readonly layout: GalleryLayout;
}

interface SectionsOptions {
  readonly items: ReadonlyArray<GalleryItem>;
  readonly provenEnd: boolean;
  readonly width: number;
  readonly targetHeight: number;
  readonly gap: number;
  readonly previous: FilesSections | null;
}

interface Section {
  readonly host: string;
  readonly items: ReadonlyArray<GalleryItem>;
  readonly last: boolean;
}

const isPhoto = ({ aspect }: GalleryItem) => aspect !== null;

const sectionsOf = (items: ReadonlyArray<GalleryItem>) => {
  const starts = Array.filter(
    Array.map(items, (_, index) => index),
    (index) => index === 0 || items[index - 1]?.group !== items[index]?.group,
  );

  return Array.filterMap(starts, (start, at) => {
    const members = items.slice(start, starts[at + 1] ?? items.length);

    return Option.map(
      Array.head(members),
      ({ key }): Section => ({ host: key, items: members, last: at === starts.length - 1 }),
    );
  });
};

const galleryHeight = (rows: ReadonlyArray<JustifiedRow>, options: SectionsOptions) => {
  if (rows.length === 0) return options.targetHeight;

  return (
    Array.reduce(rows, 0, (sum, row) => sum + Math.round(row.height)) +
    options.gap * (rows.length - 1)
  );
};

const sameGallery = (a: SectionGallery | undefined, b: SectionGallery) =>
  a !== undefined &&
  a.spaced === b.spaced &&
  a.height === b.height &&
  a.rows.length === b.rows.length &&
  Array.every(a.rows, (row, index) => row === b.rows[index]);

export const filesSections = (options: SectionsOptions): FilesSections => {
  const sections = sectionsOf(options.items);
  const photoSections = Array.filter(sections, ({ items }) => Array.some(items, isPhoto));
  const layout = galleryLayout({
    items: Array.flatMap(photoSections, ({ host, items }) =>
      Array.map(Array.filter(items, isPhoto), (item) => ({ ...item, group: host })),
    ),
    provenEnd: true,
    width: options.width,
    targetHeight: options.targetHeight,
    gap: options.gap,
    previous: options.previous?.layout ?? null,
  });
  const rowsOf = (section: Section) =>
    Array.dedupeWith(
      Array.filterMap(section.items, ({ key }) =>
        pipe(
          Option.fromNullable(layout.placements.get(key)),
          Option.map(({ row }) => row),
        ),
      ),
      (a, b) => a === b,
    );
  const galleries = new Map(
    Array.map(photoSections, (section): [string, SectionGallery] => {
      const rows = rowsOf(section);
      const spaced =
        Array.some(section.items, (item) => !isPhoto(item)) || (section.last && !options.provenEnd);
      const height = galleryHeight(rows, options) + (spaced ? options.gap : 0);
      const gallery: SectionGallery = { rows, height, spaced };
      const known = options.previous?.galleries.get(section.host);

      return [section.host, known !== undefined && sameGallery(known, gallery) ? known : gallery];
    }),
  );
  const hidden = new Set(
    Array.flatMap(sections, ({ host, items }) =>
      Array.filterMap(items, (item) =>
        isPhoto(item) && item.key !== host ? Option.some(item.key) : Option.none(),
      ),
    ),
  );

  return { hidden, galleries, layout };
};
