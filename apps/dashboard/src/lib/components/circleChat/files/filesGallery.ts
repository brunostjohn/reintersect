import { Array, Option, pipe } from "effect";

interface JustifiedTile {
  readonly id: string;
  readonly width: number;
}

export interface JustifiedRow {
  readonly height: number;
  readonly complete: boolean;
  readonly tiles: ReadonlyArray<JustifiedTile>;
}

interface JustifiedItem {
  readonly id: string;
  readonly aspect: number;
}

interface JustifiedOptions {
  readonly items: ReadonlyArray<JustifiedItem>;
  readonly width: number;
  readonly targetHeight: number;
  readonly gap: number;
}

interface JustifiedLayout {
  readonly rows: ReadonlyArray<JustifiedRow>;
  readonly open: ReadonlyArray<JustifiedItem>;
}

interface StableRowsOptions extends JustifiedOptions {
  readonly previous: ReadonlyArray<JustifiedRow>;
}

interface RowIndexes {
  readonly indexById: ReadonlyMap<string, number>;
  readonly aspectById: ReadonlyMap<string, number>;
}

interface KeptRow {
  readonly row: JustifiedRow;
  readonly start: number;
  readonly end: number;
}

export interface GalleryItem {
  readonly key: string;
  readonly group: string;
  readonly aspect: number | null;
}

export interface GalleryPlacement {
  readonly row: JustifiedRow;
  readonly height: number;
  readonly head: boolean;
  readonly slice: number;
}

export interface GalleryLayout {
  readonly width: number;
  readonly targetHeight: number;
  readonly rows: ReadonlyArray<JustifiedRow>;
  readonly placements: ReadonlyMap<string, GalleryPlacement>;
}

interface GalleryOptions {
  readonly items: ReadonlyArray<GalleryItem>;
  readonly provenEnd: boolean;
  readonly width: number;
  readonly targetHeight: number;
  readonly gap: number;
  readonly previous: GalleryLayout | null;
}

interface MediaRun {
  readonly items: ReadonlyArray<JustifiedItem>;
  readonly spacedAfter: boolean;
}

const EMPTY_LAYOUT: JustifiedLayout = { rows: [], open: [] };

const TILE_TOLERANCE_PX = 0.5;

const rowHeight = (aspects: ReadonlyArray<number>, { width, gap }: JustifiedOptions) =>
  (width - gap * (aspects.length - 1)) / Array.reduce(aspects, 0, (sum, aspect) => sum + aspect);

interface CloseRowOptions {
  readonly height: number;
  readonly complete: boolean;
}

const closeRow = (
  row: ReadonlyArray<JustifiedItem>,
  { height, complete }: CloseRowOptions,
): JustifiedRow => ({
  height,
  complete,
  tiles: Array.map(row, ({ id, aspect }) => ({ id, width: aspect * height })),
});

const justifiedRows = (options: JustifiedOptions) => {
  if (options.width <= 0) return [];

  const { rows, open } = Array.reduce(
    options.items,
    EMPTY_LAYOUT,
    ({ rows: closed, open: current }, item): JustifiedLayout => {
      const next = [...current, item];
      const height = rowHeight(
        Array.map(next, ({ aspect }) => aspect),
        options,
      );

      return height <= options.targetHeight
        ? { rows: [...closed, closeRow(next, { height, complete: true })], open: [] }
        : { rows: closed, open: next };
    },
  );

  if (open.length === 0) return rows;

  return [...rows, closeRow(open, { height: options.targetHeight, complete: false })];
};

const backwardRows = (options: JustifiedOptions) =>
  Array.map(
    Array.reverse(justifiedRows({ ...options, items: Array.reverse(options.items) })),
    (row): JustifiedRow => ({ ...row, tiles: Array.reverse(row.tiles) }),
  );

const keptRow = (row: JustifiedRow, { indexById, aspectById }: RowIndexes) =>
  pipe(
    Option.liftPredicate(row, ({ complete }) => complete),
    Option.flatMap(({ tiles }) =>
      Option.all(Array.map(tiles, ({ id }) => Option.fromNullable(indexById.get(id)))),
    ),
    Option.filter((indexes) =>
      Array.every(indexes, (index, at) => at === 0 || indexes[at - 1] === index - 1),
    ),
    Option.filter(() =>
      Array.every(
        row.tiles,
        ({ id, width }) =>
          Math.abs((aspectById.get(id) ?? 0) * row.height - width) < TILE_TOLERANCE_PX,
      ),
    ),
    Option.flatMap((indexes) =>
      Option.all({ start: Array.head(indexes), end: Array.last(indexes) }),
    ),
    Option.map(({ start, end }): KeptRow => ({ row, start, end })),
  );

const longestChain = (kept: ReadonlyArray<KeptRow>) => {
  const breaks = Array.filter(
    Array.map(kept, (_, index) => index),
    (index) => index === 0 || kept[index]?.start !== (kept[index - 1]?.end ?? -2) + 1,
  );
  const chains = Array.map(breaks, (start, at) => kept.slice(start, breaks[at + 1] ?? kept.length));
  const span = (chain: ReadonlyArray<KeptRow>) =>
    (chain.at(-1)?.end ?? 0) - (chain[0]?.start ?? 0) + 1;

  return Array.match(chains, {
    onEmpty: () => Array.empty<KeptRow>(),
    onNonEmpty: (all) =>
      Array.reduce(Array.tailNonEmpty(all), Array.headNonEmpty(all), (best, chain) =>
        span(chain) > span(best) ? chain : best,
      ),
  });
};

const stableJustifiedRows = ({ previous, ...options }: StableRowsOptions) => {
  if (options.width <= 0) return [];

  const indexById = new Map(Array.map(options.items, ({ id }, index) => [id, index] as const));
  const aspectById = new Map(Array.map(options.items, ({ id, aspect }) => [id, aspect] as const));
  const chain = longestChain(
    Array.filterMap(previous, (row) => keptRow(row, { indexById, aspectById })),
  );
  const [first] = chain;
  const last = chain.at(-1);

  if (first === undefined || last === undefined) return justifiedRows(options);

  return [
    ...backwardRows({ ...options, items: options.items.slice(0, first.start) }),
    ...Array.map(chain, ({ row }) => row),
    ...justifiedRows({ ...options, items: options.items.slice(last.end + 1) }),
  ];
};

const mediaRuns = ({ items, provenEnd }: Pick<GalleryOptions, "items" | "provenEnd">) => {
  const starts = Array.filter(
    Array.map(items, (_, index) => index),
    (index) => {
      const item = items[index];
      const previous = items[index - 1];

      return (
        item?.aspect != null &&
        (previous === undefined || previous.aspect === null || previous.group !== item.group)
      );
    },
  );

  return Array.map(starts, (start): MediaRun => {
    const group = items[start]?.group;
    const length = Array.findFirstIndex(
      items.slice(start),
      (item) => item.aspect === null || item.group !== group,
    ).pipe(Option.getOrElse(() => items.length - start));
    const next = items[start + length];

    return {
      items: Array.filterMap(items.slice(start, start + length), ({ key, aspect }) =>
        aspect === null ? Option.none() : Option.some({ id: key, aspect }),
      ),
      spacedAfter: next === undefined ? !provenEnd : next.group === group,
    };
  });
};

const slicesOf = (row: JustifiedRow, spaced: boolean, gap: number) => {
  const total = Math.round(row.height) + (spaced ? gap : 0);
  const count = row.tiles.length;
  const base = Math.max(1, Math.floor(total / count));

  return Array.map(row.tiles, (_, index) =>
    index === count - 1 ? Math.max(1, total - base * (count - 1)) : base,
  );
};

const sameRow = (a: JustifiedRow, b: JustifiedRow) =>
  a.complete === b.complete &&
  a.height === b.height &&
  a.tiles.length === b.tiles.length &&
  Array.every(a.tiles, (tile, index) => {
    const other = b.tiles[index];

    return other !== undefined && other.id === tile.id && other.width === tile.width;
  });

const sameRowPlacement = (a: GalleryPlacement | undefined, b: GalleryPlacement) =>
  a !== undefined &&
  a.row === b.row &&
  a.height === b.height &&
  a.head === b.head &&
  a.slice === b.slice;

export const galleryLayout = ({
  items,
  provenEnd,
  width,
  targetHeight,
  gap,
  previous,
}: GalleryOptions): GalleryLayout => {
  const reusable =
    previous !== null && previous.width === width && previous.targetHeight === targetHeight;
  const previousRows = reusable ? previous.rows : [];
  const previousPlacements = reusable ? previous.placements : new Map<string, GalleryPlacement>();
  const previousByHead = new Map(
    Array.filterMap(previousRows, (row) =>
      Option.map(Array.head(row.tiles), ({ id }) => [id, row] as const),
    ),
  );
  const reused = (row: JustifiedRow) =>
    pipe(
      Array.head(row.tiles),
      Option.flatMap(({ id }) => Option.fromNullable(previousByHead.get(id))),
      Option.filter((known) => sameRow(known, row)),
      Option.getOrElse(() => row),
    );
  const laid = Array.map(mediaRuns({ items, provenEnd }), (run) => {
    const rows = Array.map(
      stableJustifiedRows({ items: run.items, previous: previousRows, width, targetHeight, gap }),
      reused,
    );

    return Array.map(rows, (row, index) => ({
      row,
      spaced: index < rows.length - 1 || run.spacedAfter,
    }));
  });
  const flat = Array.flatten(laid);
  const placements = new Map(
    Array.flatMap(flat, ({ row, spaced }) => {
      const slices = slicesOf(row, spaced, gap);

      return Array.map(row.tiles, ({ id }, index): [string, GalleryPlacement] => {
        const placement: GalleryPlacement = {
          row,
          height: Math.round(row.height),
          head: index === 0,
          slice: slices[index] ?? 1,
        };
        const known = previousPlacements.get(id);

        return [id, known !== undefined && sameRowPlacement(known, placement) ? known : placement];
      });
    }),
  );

  return { width, targetHeight, rows: Array.map(flat, ({ row }) => row), placements };
};
