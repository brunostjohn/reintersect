import type { KlipyGif } from "@/lib/gifs/types";
import { Array, Option } from "effect";

const GIF_COLUMNS = 2;
export const GIF_TILE_GAP = 6;
export const GIF_LIST_GUTTER = 16 - GIF_TILE_GAP / 2;
const MIN_TILE_RATIO = 0.6;
const MAX_TILE_RATIO = 2.4;
const BALANCE_TOLERANCE = 8;
const MAX_STRETCH = 0.25;

export interface GifPlacement {
  readonly gif: KlipyGif;
  readonly height: number;
}

export type GifColumn = ReadonlyArray<GifPlacement>;

export type GifColumns = readonly [GifColumn, GifColumn];

export interface GifChunk {
  readonly key: string;
  readonly height: number;
  readonly columns: GifColumns;
}

export interface GifChunkOptions {
  readonly gifs: ReadonlyArray<KlipyGif>;
  readonly listWidth: number;
  readonly chunkHeight: number;
  readonly complete: boolean;
}

interface OpenChunk {
  readonly columns: GifColumns;
  readonly ids: ReadonlyArray<number>;
}

interface Packing {
  readonly chunks: ReadonlyArray<GifChunk>;
  readonly open: Option.Option<OpenChunk>;
}

const EMPTY_COLUMNS: GifColumns = [[], []];

const EMPTY_PACKING: Packing = { chunks: [], open: Option.none() };

const gifTileRatio = (gif: KlipyGif) =>
  Math.min(
    MAX_TILE_RATIO,
    Math.max(MIN_TILE_RATIO, gif.file.sm.gif.width / gif.file.sm.gif.height),
  );

const gifTileWidth = (listWidth: number) =>
  (listWidth - GIF_LIST_GUTTER * 2) / GIF_COLUMNS - GIF_TILE_GAP;

const tileHeights = (column: GifColumn) =>
  Array.reduce(column, 0, (total, tile) => total + tile.height);

const columnHeight = (column: GifColumn) => tileHeights(column) + column.length * GIF_TILE_GAP;

const shorterSide = ([left, right]: GifColumns) =>
  columnHeight(right) < columnHeight(left) ? 1 : 0;

const withShorter = (columns: GifColumns, change: (column: GifColumn) => GifColumn): GifColumns =>
  shorterSide(columns) === 0 ? [change(columns[0]), columns[1]] : [columns[0], change(columns[1])];

const stretchLast = (column: GifColumn, extra: number) =>
  Array.modify(column, column.length - 1, (tile) => ({ ...tile, height: tile.height + extra }));

const stretchEvenly = (column: GifColumn, extra: number) => {
  const total = tileHeights(column);
  const reach = (upTo: number) => Math.round((extra * upTo) / total);
  const ends = Array.drop(
    Array.scan(column, 0, (sum, tile) => sum + tile.height),
    1,
  );

  return Array.zipWith(column, ends, (tile, end) => ({
    ...tile,
    height: tile.height + reach(end) - reach(end - tile.height),
  }));
};

const lastTileHeight = (column: GifColumn) =>
  Option.match(Array.last(column), { onNone: () => 0, onSome: (tile) => tile.height });

const closedColumns = (columns: GifColumns, chunkHeight: number): Option.Option<GifColumns> => {
  const [left, right] = columns;
  if (left.length === 0 || right.length === 0) return Option.none();

  const gap = Math.abs(columnHeight(left) - columnHeight(right));
  const shorter = columns[shorterSide(columns)];
  const tall = Math.max(columnHeight(left), columnHeight(right)) >= chunkHeight;

  if (gap <= BALANCE_TOLERANCE || (tall && gap <= lastTileHeight(shorter) * MAX_STRETCH)) {
    return Option.some(withShorter(columns, (column) => stretchLast(column, gap)));
  }
  if (tall && gap <= tileHeights(shorter) * MAX_STRETCH) {
    return Option.some(withShorter(columns, (column) => stretchEvenly(column, gap)));
  }

  return Option.none();
};

const placeTile = (columns: GifColumns, tile: GifPlacement) =>
  withShorter(columns, (column) => [...column, tile]);

const chunkOf = ({ columns, ids }: OpenChunk, listWidth: number): GifChunk => ({
  key: `${listWidth}:${ids.join(".")}`,
  height: Math.max(columnHeight(columns[0]), columnHeight(columns[1])),
  columns,
});

export const gifChunks = ({ gifs, listWidth, chunkHeight, complete }: GifChunkOptions) => {
  const tileWidth = gifTileWidth(listWidth);
  const unique = Array.dedupeWith(gifs, (a, b) => a.id === b.id);
  const packing = Array.reduce(unique, EMPTY_PACKING, (current, gif): Packing => {
    const tile = { gif, height: Math.max(1, Math.round(tileWidth / gifTileRatio(gif))) };
    const open = Option.match(current.open, {
      onNone: () => ({ columns: placeTile(EMPTY_COLUMNS, tile), ids: [gif.id] }),
      onSome: (chunk) => ({ columns: placeTile(chunk.columns, tile), ids: [...chunk.ids, gif.id] }),
    });

    return Option.match(closedColumns(open.columns, chunkHeight), {
      onNone: () => ({ chunks: current.chunks, open: Option.some(open) }),
      onSome: (columns) => ({
        chunks: [...current.chunks, chunkOf({ ...open, columns }, listWidth)],
        open: Option.none(),
      }),
    });
  });

  const holdTail = !complete && packing.chunks.length > 0;

  return Option.match(packing.open, {
    onNone: () => packing.chunks,
    onSome: (open) => (holdTail ? packing.chunks : [...packing.chunks, chunkOf(open, listWidth)]),
  });
};
