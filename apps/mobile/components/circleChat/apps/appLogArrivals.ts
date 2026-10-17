import { Array, Option } from "effect";

export interface SplitArrivalsOptions<Row> {
  readonly rows: ReadonlyArray<Row>;
  readonly known: ReadonlySet<string> | null;
  readonly keyOf: (row: Row) => string;
}

export interface SplitArrivals<Row> {
  readonly shown: ReadonlyArray<Row>;
  readonly held: ReadonlyArray<Row>;
}

export const splitArrivals = <Row>({
  rows,
  known,
  keyOf,
}: SplitArrivalsOptions<Row>): SplitArrivals<Row> => {
  if (known === null) return { shown: rows, held: [] };

  return Option.match(
    Array.findFirstIndex(rows, (row) => known.has(keyOf(row))),
    {
      onNone: () => ({ shown: rows, held: [] }),
      onSome: (firstKnown) => ({ shown: rows.slice(firstKnown), held: rows.slice(0, firstKnown) }),
    },
  );
};

export const unknownKeys = <Row>({ rows, known, keyOf }: SplitArrivalsOptions<Row>) =>
  Array.filter(Array.map(rows, keyOf), (key) => known === null || !known.has(key));

interface LogScrollOptions {
  readonly offset: number;
  readonly restingTop: number;
  readonly viewport: number;
}

const HEAD_SLACK_PX = 4;

export const logScrollState = ({ offset, restingTop, viewport }: LogScrollOptions) => ({
  atHead: offset <= restingTop + HEAD_SLACK_PX,
  away: offset - restingTop > viewport,
});
