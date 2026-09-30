import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import {
  getTableExtensions,
  TABLE_CELL_MIN_WIDTH,
  TABLE_CELL_SPAN_MAX,
  TABLE_COLWIDTH_MAX,
  TABLE_COLWIDTH_MIN,
  TABLE_MAX_COLUMNS,
  TABLE_MAX_ROWS,
} from "@reintersect/tiptap/isomorphic";
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
import { Array, Number, Option, pipe } from "effect";
import { tabToNextCell } from "./keyboard.ts";
import { TablePaste } from "./paste.ts";
import { positionedCells, positionedTables } from "./traversal.ts";

const clampColumnWidth = Number.clamp({ minimum: TABLE_COLWIDTH_MIN, maximum: TABLE_COLWIDTH_MAX });

const fitColumnWidth = (width: number) =>
  width > 0 ? clampColumnWidth(Math.round(width)) : TABLE_CELL_MIN_WIDTH;

const refittedColumnWidths = (cell: ProseMirrorNode) =>
  pipe(
    Option.fromNullable<ReadonlyArray<number>>(cell.attrs.colwidth),
    Option.filter(Array.some((width) => fitColumnWidth(width) !== width)),
    Option.map(Array.map(fitColumnWidth)),
  );

const overflow = (value: number, limit: number) => (value > limit ? value - limit : 0);

const tableExcess = (table: ProseMirrorNode) => {
  const map = TableMap.get(table);
  const spans = Array.flatMap(table.children, (row) =>
    Array.map(
      row.children,
      (cell) =>
        overflow(cell.attrs.colspan, TABLE_CELL_SPAN_MAX) +
        overflow(cell.attrs.rowspan, TABLE_CELL_SPAN_MAX),
    ),
  );

  return (
    overflow(map.height, TABLE_MAX_ROWS) +
    overflow(map.width, TABLE_MAX_COLUMNS) +
    Number.sumAll(spans)
  );
};

const documentTableExcess = (doc: ProseMirrorNode) =>
  Number.sumAll(Array.map(positionedTables(doc), ({ node }) => tableExcess(node)));

const tableLimitsPlugin = () =>
  new Plugin({
    key: new PluginKey("tableLimits"),
    filterTransaction: (tr, state) =>
      !tr.docChanged || documentTableExcess(tr.doc) <= documentTableExcess(state.doc),
  });

const columnWidthClampPlugin = () =>
  new Plugin({
    key: new PluginKey("tableColumnWidthClamp"),
    appendTransaction: (transactions, _previous, state) => {
      if (!transactions.some((tr) => tr.docChanged)) return null;

      const refits = Array.flatMap(positionedTables(state.doc), (table) =>
        Array.filterMap(positionedCells(table), (cell) =>
          Option.map(refittedColumnWidths(cell.node), (colwidth) => ({ ...cell, colwidth })),
        ),
      );

      if (Array.isEmptyReadonlyArray(refits)) return null;

      return Array.reduce(refits, state.tr, (tr, { node, pos, colwidth }) =>
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, colwidth }),
      );
    },
  });

export const TableEditing = Extension.create({
  name: "tableEditing",

  addKeyboardShortcuts() {
    return { Tab: tabToNextCell };
  },

  addProseMirrorPlugins() {
    return [tableLimitsPlugin(), columnWidthClampPlugin()];
  },
});

export const getSvelteTableExtensions = () => [
  ...getTableExtensions({ resizable: true }),
  TableEditing,
  TablePaste,
];
