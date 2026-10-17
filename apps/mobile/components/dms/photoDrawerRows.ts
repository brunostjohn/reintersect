import { Array } from "effect";

export interface KeyedTile {
  readonly key: string;
}

export interface TileRow<T extends KeyedTile> {
  readonly key: string;
  readonly tiles: ReadonlyArray<T>;
}

export const tileRows = <T extends KeyedTile>(
  tiles: ReadonlyArray<T>,
  columns: number,
): ReadonlyArray<TileRow<T>> =>
  Array.map(Array.chunksOf(tiles, columns), (chunk) => ({
    key: Array.headNonEmpty(chunk).key,
    tiles: chunk,
  }));
