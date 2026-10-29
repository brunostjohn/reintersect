import { Array, Either, Option, Order } from "effect";

export const MATCHING_MAX_SMALLER_SIDE = 16;

export interface MatchedPair {
  readonly row: number;
  readonly column: number;
  readonly weight: number;
}

interface MaskCell {
  readonly value: number;
  readonly choice: number;
}

type Backtrack = readonly [number, ReadonlyArray<MatchedPair>];

const UNMATCHED = -1;

const byRow = Order.mapInput(Order.number, ({ row }: MatchedPair) => row);

const transpose = (weights: ReadonlyArray<ReadonlyArray<number>>, columns: number) =>
  Array.makeBy(columns, (column) => Array.map(weights, (row) => row[column] ?? 0));

interface BestCellOptions {
  readonly previous: ReadonlyArray<MaskCell>;
  readonly row: ReadonlyArray<number>;
  readonly mask: number;
}

const bestCell = ({ previous, row, mask }: BestCellOptions) =>
  Array.reduce(
    Array.range(0, row.length - 1),
    { value: previous[mask].value, choice: UNMATCHED },
    (best: MaskCell, column): MaskCell => {
      const bit = 2 ** column;
      const weight = row[column];

      if (Math.floor(mask / bit) % 2 === 0 || !(weight > 0)) return best;

      const value = previous[mask - bit].value + weight;

      return value > best.value ? { value, choice: column } : best;
    },
  );

const solveByColumnMasks = (weights: ReadonlyArray<ReadonlyArray<number>>, columns: number) => {
  const size = 2 ** columns;
  const padded = Array.map(weights, (row) => Array.makeBy(columns, (column) => row[column] ?? 0));
  const first = Array.makeBy(size, (): MaskCell => ({ value: 0, choice: UNMATCHED }));

  const layers = Array.reduce(padded, Array.of(first), (built, row) =>
    Array.append(
      built,
      Array.makeBy(size, (mask) => bestCell({ previous: Array.lastNonEmpty(built), row, mask })),
    ),
  );
  const last = Array.lastNonEmpty(layers);
  const finalMask = Array.reduce(Array.range(0, size - 1), 0, (best, mask) =>
    last[mask].value > last[best].value ? mask : best,
  );
  const start: Backtrack = [finalMask, []];

  const [, pairs] = Array.reduce(
    Array.reverse(Array.range(1, padded.length)),
    start,
    ([mask, found], row): Backtrack => {
      const { choice } = layers[row][mask];

      return choice === UNMATCHED
        ? [mask, found]
        : [
            mask - 2 ** choice,
            [...found, { row: row - 1, column: choice, weight: padded[row - 1][choice] }],
          ];
    },
  );

  return Array.reverse(pairs);
};

const swapSides = (pairs: ReadonlyArray<MatchedPair>) =>
  Array.map(
    pairs,
    ({ row, column, weight }): MatchedPair => ({ row: column, column: row, weight }),
  );

export const optimalMatching = (weights: ReadonlyArray<ReadonlyArray<number>>) => {
  const rows = weights.length;
  const columns = Math.max(0, ...Array.map(weights, (row) => row.length));

  return Either.map(
    Either.liftPredicate(
      Math.min(rows, columns),
      (smaller) => smaller <= MATCHING_MAX_SMALLER_SIDE,
      (smaller) =>
        `exact matching takes at most ${MATCHING_MAX_SMALLER_SIDE} items on the smaller side, got ${smaller}`,
    ),
    (smaller): ReadonlyArray<MatchedPair> => {
      if (smaller === 0) return [];

      return Array.sort(
        columns <= rows
          ? solveByColumnMasks(weights, columns)
          : swapSides(solveByColumnMasks(transpose(weights, columns), rows)),
        byRow,
      );
    },
  );
};

const byWeight = Order.reverse(Order.mapInput(Order.number, ({ weight }: MatchedPair) => weight));

export const greedyMatching = (weights: ReadonlyArray<ReadonlyArray<number>>) =>
  Array.sort(
    Array.reduce(
      Array.sort(
        Array.flatMap(weights, (row, rowIndex) =>
          Array.filterMap(row, (weight, column) =>
            Option.liftPredicate(
              { row: rowIndex, column, weight } satisfies MatchedPair,
              () => weight > 0,
            ),
          ),
        ),
        byWeight,
      ),
      Array.empty<MatchedPair>(),
      (chosen, pair) =>
        Array.some(chosen, ({ row, column }) => row === pair.row || column === pair.column)
          ? chosen
          : [...chosen, pair],
    ),
    byRow,
  );

export const bestMatching = (weights: ReadonlyArray<ReadonlyArray<number>>) =>
  Either.getOrElse(optimalMatching(weights), () => greedyMatching(weights));
