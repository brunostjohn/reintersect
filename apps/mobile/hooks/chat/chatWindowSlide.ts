import { Array, Option } from "effect";

const NO_ROWS: readonly never[] = [];

interface SlidRowsOptions<TRow> {
  readonly shown: readonly TRow[];
  readonly live: readonly TRow[];
  readonly keyOf: (row: TRow) => string;
}

export const slidRows = <TRow>({ shown, live, keyOf }: SlidRowsOptions<TRow>) => {
  const [first] = live;
  if (first === undefined) return NO_ROWS;

  const firstKey = keyOf(first);

  return Option.match(
    Array.findFirstIndex(shown, (row) => keyOf(row) === firstKey),
    {
      onNone: () => NO_ROWS,
      onSome: (index) => shown.slice(0, index),
    },
  );
};
