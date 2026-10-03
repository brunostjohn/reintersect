import { Array, Option } from "effect";

const COLUMN_GAP = 2;

export const renderColumns = (rows: ReadonlyArray<ReadonlyArray<string>>) => {
  const widths = Array.reduce(rows, Array.empty<number>(), (current, row) =>
    Array.map(row, (cell, column) =>
      Math.max(
        cell.length,
        Option.getOrElse(Array.get(current, column), () => 0),
      ),
    ),
  );

  return Array.map(rows, (row) =>
    Array.join(
      Array.map(row, (cell, column) =>
        cell.padEnd(Option.getOrElse(Array.get(widths, column), () => 0) + COLUMN_GAP),
      ),
      "",
    ).trimEnd(),
  );
};
