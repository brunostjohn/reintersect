import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { TableBounds } from "./types.ts";
import { TABLE_CELL_SPAN_MAX, TableCellSpanSchema } from "@reintersect/tiptap/isomorphic";
import { Fragment } from "@tiptap/pm/model";
import { TableMap, tableNodeTypes } from "@tiptap/pm/tables";
import { Array, HashMap, HashSet, Option, pipe, Schema } from "effect";

interface CellRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

interface PlacedCell {
  readonly cell: ProseMirrorNode;
  readonly rect: CellRect;
}

const isAllowedSpan = Schema.is(TableCellSpanSchema);
const isPositiveInt = Schema.is(Schema.Int.pipe(Schema.positive()));

const slotKey = (row: number, column: number) => `${row}:${column}`;

const indexes = (count: number) => (count > 0 ? Array.range(0, count - 1) : []);

const between = (start: number, end: number) => Array.map(indexes(end - start), (i) => start + i);

const spanOrOne = (value: unknown) => (isPositiveInt(value) ? value : 1);

const cellsOf = (table: ProseMirrorNode) => Array.flatMap(table.children, (row) => row.children);

export const tableExceeds = (table: ProseMirrorNode, bounds: TableBounds) => {
  const map = TableMap.get(table);

  return map.width > bounds.columns || map.height > bounds.rows;
};

export const tableNeedsFit = (table: ProseMirrorNode, bounds: TableBounds) =>
  Array.some(
    cellsOf(table),
    (cell) => !(isAllowedSpan(cell.attrs.colspan) && isAllowedSpan(cell.attrs.rowspan)),
  ) || tableExceeds(table, bounds);

const withValidSpans = (table: ProseMirrorNode) =>
  table.copy(
    Fragment.fromArray(
      Array.map(table.children, (row) =>
        row.copy(
          Fragment.fromArray(
            Array.map(row.children, (cell) =>
              cell.type.create(
                {
                  ...cell.attrs,
                  colspan: spanOrOne(cell.attrs.colspan),
                  rowspan: spanOrOne(cell.attrs.rowspan),
                },
                cell.content,
                cell.marks,
              ),
            ),
          ),
        ),
      ),
    ),
  );

const cellRects = (map: TableMap) =>
  Array.reduce(map.map, HashMap.empty<number, CellRect>(), (rects, pos, index) => {
    if (pos === 0) return rects;

    const left = index % map.width;
    const top = Math.floor(index / map.width);
    const slot = { left, top, right: left + 1, bottom: top + 1 };

    return HashMap.modifyAt(rects, pos, (rect) =>
      Option.some(
        Option.match(rect, {
          onNone: () => slot,
          onSome: (current) => ({
            ...current,
            right: Math.max(current.right, slot.right),
            bottom: Math.max(current.bottom, slot.bottom),
          }),
        }),
      ),
    );
  });

const fittedColumnWidths = (colwidth: ReadonlyArray<number> | null, colspan: number) =>
  pipe(
    Option.fromNullable(colwidth),
    Option.map(Array.take(colspan)),
    Option.filter((widths) => widths.length === colspan),
    Option.getOrNull,
  );

const resizedCell = ({ cell, rect }: PlacedCell) => {
  const colspan = rect.right - rect.left;

  return cell.type.create(
    {
      ...cell.attrs,
      colspan,
      rowspan: rect.bottom - rect.top,
      colwidth: fittedColumnWidths(cell.attrs.colwidth, colspan),
    },
    cell.content,
    cell.marks,
  );
};

export const fitTable = (source: ProseMirrorNode, bounds: TableBounds) => {
  const table = withValidSpans(source);
  const map = TableMap.get(table);
  const rows = Math.min(map.height, bounds.rows);
  const columns = Math.min(map.width, bounds.columns);
  const placed = pipe(
    HashMap.toEntries(cellRects(map)),
    Array.filter(([, rect]) => rect.top < rows && rect.left < columns),
    Array.filterMap(([pos, rect]) =>
      Option.map(Option.fromNullable(table.nodeAt(pos)), (cell) => ({
        cell,
        rect: {
          ...rect,
          right: Math.min(rect.right, columns, rect.left + TABLE_CELL_SPAN_MAX),
          bottom: Math.min(rect.bottom, rows, rect.top + TABLE_CELL_SPAN_MAX),
        },
      })),
    ),
  );
  const origins = HashMap.fromIterable(
    Array.map(placed, (cell) => [slotKey(cell.rect.top, cell.rect.left), cell] as const),
  );
  const covered = HashSet.fromIterable(
    Array.flatMap(placed, ({ rect }) =>
      Array.flatMap(between(rect.top, rect.bottom), (row) =>
        Array.map(between(rect.left, rect.right), (column) => slotKey(row, column)),
      ),
    ),
  );
  const padding = Option.fromNullable(tableNodeTypes(table.type.schema).cell.createAndFill());

  const rowCells = (row: number) =>
    Array.flatMap(indexes(columns), (column) =>
      Option.match(HashMap.get(origins, slotKey(row, column)), {
        onSome: (cell) => [resizedCell(cell)],
        onNone: () => (HashSet.has(covered, slotKey(row, column)) ? [] : Option.toArray(padding)),
      }),
    );

  return table.copy(
    Fragment.fromArray(
      Array.map(indexes(rows), (row) => table.child(row).copy(Fragment.fromArray(rowCells(row)))),
    ),
  );
};
