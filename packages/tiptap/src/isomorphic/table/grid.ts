import type { JSONContent } from "@tiptap/core";
import { Array, HashMap, Number, Option, pipe, Schema } from "effect";
import { TABLE_CELL_SPAN_MAX } from "./attrs.ts";

export type TableGridSlot = Option.Option<JSONContent>;

interface Placement {
  readonly slots: HashMap.HashMap<string, TableGridSlot>;
  readonly width: number;
}

const EMPTY_PLACEMENT: Placement = { slots: HashMap.empty(), width: 0 };

const slotKey = (row: number, column: number) => `${row}:${column}`;

const indexes = (count: number) => (count > 0 ? Array.range(0, count - 1) : []);

export const tableCellSpan = (value: unknown) =>
  pipe(
    Schema.decodeUnknownOption(Schema.Int)(value),
    Option.map(Number.clamp({ minimum: 1, maximum: TABLE_CELL_SPAN_MAX })),
    Option.getOrElse(() => 1),
  );

export const tableRowCells = (table: JSONContent) =>
  Array.map(table.content ?? [], (row) => row.content ?? []);

const placeCells = (rows: ReadonlyArray<ReadonlyArray<JSONContent>>) =>
  Array.reduce(rows, EMPTY_PLACEMENT, (placement, cells, row) => {
    const freeColumn = (column: number): number =>
      HashMap.has(placement.slots, slotKey(row, column)) ? freeColumn(column + 1) : column;

    return Array.reduce(cells, { ...placement, column: 0 }, (state, cell) => {
      const column = freeColumn(state.column);
      const colspan = tableCellSpan(cell.attrs?.colspan);
      const rowspan = Math.min(tableCellSpan(cell.attrs?.rowspan), rows.length - row);
      const covered = Array.flatMap(indexes(rowspan), (rowOffset) =>
        Array.map(indexes(colspan), (columnOffset) => {
          const origin = rowOffset === 0 && columnOffset === 0;

          return [
            slotKey(row + rowOffset, column + columnOffset),
            origin ? Option.some(cell) : Option.none(),
          ] as const;
        }),
      );

      return {
        slots: HashMap.union(state.slots, HashMap.fromIterable(covered)),
        width: Math.max(state.width, column + colspan),
        column: column + colspan,
      };
    });
  });

export const tableColumnCount = (table: JSONContent) => placeCells(tableRowCells(table)).width;

export const tableGrid = (table: JSONContent) => {
  const rows = tableRowCells(table);
  const { slots, width } = placeCells(rows);

  return Array.map(rows, (_, row) =>
    Array.map(indexes(width), (column) => Option.flatten(HashMap.get(slots, slotKey(row, column)))),
  );
};
