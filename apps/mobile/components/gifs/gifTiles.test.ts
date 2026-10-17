/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { KlipyGif } from "@/lib/gifs/types";
import type { GifChunk, GifColumn } from "./gifTiles";
import { Array, Order } from "effect";
import { GIF_LIST_GUTTER, GIF_TILE_GAP, gifChunks } from "./gifTiles";

const LIST_WIDTH = 393;
const TILE_WIDTH = (LIST_WIDTH - GIF_LIST_GUTTER * 2) / 2 - GIF_TILE_GAP;
const MAX_CROP = 0.2;
const CHUNK_HEIGHT = 426;
const MAX_TILE_HEIGHT = Math.round(TILE_WIDTH / 0.6) + GIF_TILE_GAP;
const PACKING = { listWidth: LIST_WIDTH, chunkHeight: CHUNK_HEIGHT, complete: true };
const PAGING = { ...PACKING, complete: false };

const SIZES: ReadonlyArray<readonly [number, number]> = [
  [480, 270],
  [320, 240],
  [200, 200],
  [270, 480],
  [500, 208],
  [240, 320],
  [400, 300],
  [300, 500],
  [498, 280],
  [220, 260],
  [360, 202],
  [256, 256],
];

const gif = (id: number, width: number, height: number): KlipyGif => {
  const file = { url: "https://static.klipy.com/a.gif", width, height };

  return {
    id,
    slug: `gif-${id}`,
    title: `GIF ${id}`,
    type: "gif",
    file: { hd: { gif: file }, sm: { gif: file } },
  };
};

const gifs = (count: number, offset = 0) =>
  Array.makeBy(count, (index) => {
    const [width, height] = SIZES[(index + offset) % SIZES.length] ?? [1, 1];
    return gif(index + offset + 1, width, height);
  });

const naturalHeight = ({ file }: KlipyGif) =>
  Math.max(
    1,
    Math.round(TILE_WIDTH / Math.min(2.4, Math.max(0.6, file.sm.gif.width / file.sm.gif.height))),
  );

const columnHeight = (column: GifColumn) =>
  Array.reduce(column, 0, (total, tile) => total + tile.height + GIF_TILE_GAP);

const scattered = (count: number) =>
  Array.makeBy(count, (index) =>
    gif(index + 1, 100 + ((index * 337) % 500), 100 + ((index * 211 + 97) % 500)),
  );

const tilesOf = (chunks: ReadonlyArray<GifChunk>) =>
  Array.flatMap(chunks, ({ columns }) => [...columns[0], ...columns[1]]);

describe("gifChunks", () => {
  it("places every gif exactly once and drops gifs repeated by a later page", () => {
    const page = gifs(30);
    const chunks = gifChunks({
      ...PACKING,
      gifs: [...page, ...page.slice(20), ...gifs(10, 30)],
    });
    const ids = Array.map(tilesOf(chunks), ({ gif: placed }) => placed.id);

    expect(Array.sort(ids, Order.number)).toEqual(Array.makeBy(40, (index) => index + 1));
  });

  it("ends every closed chunk with both columns flush and the chunk sized to them", () => {
    const chunks = gifChunks({ ...PAGING, gifs: [...gifs(120), ...scattered(120)] });

    Array.forEach(chunks, ({ columns, height }) => {
      expect(columnHeight(columns[0])).toBe(height);
      expect(columnHeight(columns[1])).toBe(height);
    });
  });

  it("stretches a tile by at most about a fifth of its cover crop", () => {
    const tiles = tilesOf(gifChunks({ ...PACKING, gifs: [...gifs(240), ...scattered(240)] }));

    Array.forEach(tiles, ({ gif: placed, height }) => {
      const natural = naturalHeight(placed);

      expect(height).toBeGreaterThanOrEqual(natural);
      expect((height - natural) / height).toBeLessThanOrEqual(MAX_CROP + 0.01);
    });
  });

  it("closes a pair of matching tiles straight away", () => {
    const squares = Array.makeBy(6, (index) => gif(index + 1, 200, 200));
    const chunks = gifChunks({ ...PACKING, gifs: squares });

    expect(Array.map(chunks, ({ columns }) => [columns[0].length, columns[1].length])).toEqual([
      [1, 1],
      [1, 1],
      [1, 1],
    ]);
  });

  it("closes chunks near the target height so only a few screens of tiles mount", () => {
    const chunks = gifChunks({ ...PAGING, gifs: [...gifs(240), ...scattered(240)] });

    Array.forEach(chunks, ({ height }) => {
      expect(height).toBeLessThan(CHUNK_HEIGHT + MAX_TILE_HEIGHT * 2);
    });
  });

  it("never changes a chunk it has shown when the next page arrives", () => {
    const first = gifChunks({ ...PAGING, gifs: scattered(30) });
    const both = gifChunks({ ...PAGING, gifs: [...scattered(30), ...gifs(30, 30)] });

    expect(first.length).toBeGreaterThan(0);
    expect(both.slice(0, first.length)).toEqual(first);
  });

  it("holds the ragged tail back while more pages are coming", () => {
    const shown = gifChunks({ ...PAGING, gifs: scattered(30) });
    const finished = gifChunks({ ...PACKING, gifs: scattered(30) });
    const ids = (chunks: ReadonlyArray<GifChunk>) =>
      Array.map(tilesOf(chunks), ({ gif: placed }) => placed.id);

    expect(ids(finished).length).toBe(30);
    expect(ids(shown).length).toBeLessThan(30);
    expect(finished.slice(0, shown.length)).toEqual(shown);
  });

  it("shows a lone ragged chunk at natural heights when nothing has closed yet", () => {
    const chunks = gifChunks({ ...PAGING, gifs: [gif(1, 200, 200), gif(2, 270, 480)] });
    const tail = chunks[chunks.length - 1];

    expect(chunks).toHaveLength(1);
    expect(
      Array.map(tilesOf(chunks), ({ gif: placed, height }) => height === naturalHeight(placed)),
    ).toEqual([true, true]);
    expect(tail?.height).toBe(
      Math.max(columnHeight(tail?.columns[0] ?? []), columnHeight(tail?.columns[1] ?? [])),
    );
  });

  it("gives chunks new keys when the tail grows or the width changes", () => {
    const short = gifChunks({ ...PACKING, gifs: [gif(1, 200, 200), gif(2, 270, 480)] });
    const longer = gifChunks({
      ...PACKING,
      gifs: [gif(1, 200, 200), gif(2, 270, 480), gif(3, 480, 270)],
    });
    const wider = gifChunks({
      ...PACKING,
      gifs: [gif(1, 200, 200), gif(2, 270, 480)],
      listWidth: 430,
    });

    expect(longer[0]?.key).not.toBe(short[0]?.key);
    expect(wider[0]?.key).not.toBe(short[0]?.key);
  });

  it("sizes tiles from the preview's aspect ratio, clamping panoramas and strips", () => {
    const tiles = tilesOf(
      gifChunks({
        ...PACKING,
        gifs: [gif(1, 320, 240), gif(2, 1000, 100), gif(3, 100, 1000)],
      }),
    );
    const heightOf = (id: number) => tiles.find(({ gif: placed }) => placed.id === id)?.height;

    expect(heightOf(1)).toBe(Math.round(TILE_WIDTH / (4 / 3)));
    expect(heightOf(2)).toBe(Math.round(TILE_WIDTH / 2.4));
    expect(heightOf(3)).toBe(Math.round(TILE_WIDTH / 0.6));
  });
});
