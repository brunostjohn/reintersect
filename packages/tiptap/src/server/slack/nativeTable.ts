import type { JSONContent } from "@tiptap/core";
import type { SlackTableBlock, SlackTableCell, SlackTableColumnSetting } from "./types.ts";
import { Array, Number, Option, String } from "effect";
import { tableRows } from "#isomorphic/index.ts";
import { richSection, richTextBlock } from "./kit.ts";
import { clipLine } from "./limits.ts";
import { opensWithHeaderRow } from "./table.ts";

const SLACK_NATIVE_TABLE_MAX_ROWS = 100;

const SLACK_NATIVE_TABLE_MAX_COLUMNS = 20;

const SLACK_NATIVE_TABLE_CELL_MAX_CHARS = 200;

const SLACK_NATIVE_TABLE_MAX_CHARS = 10_000;

const NUMERIC_CELL = /^[-+]?[$€£]?\d[\d,.]*\s?%?$/u;

const EMPTY_CELL_TEXT = " ";

const rawCell = (text: string): SlackTableCell => ({
  type: "raw_text",
  text: String.isEmpty(text) ? EMPTY_CELL_TEXT : text,
});

const headerCell = (text: string): SlackTableCell =>
  String.isEmpty(text)
    ? rawCell(text)
    : richTextBlock([richSection([{ type: "text", text, style: { bold: true } }])]);

const columnSetting = (cells: ReadonlyArray<string>): SlackTableColumnSetting => {
  const filled = Array.filter(cells, String.isNonEmpty);

  return Array.isNonEmptyReadonlyArray(filled) &&
    Array.every(filled, (cell) => NUMERIC_CELL.test(cell))
    ? { align: "right" }
    : { is_wrapped: true };
};

const fitsNatively = (rows: ReadonlyArray<ReadonlyArray<string>>) =>
  rows.length <= SLACK_NATIVE_TABLE_MAX_ROWS &&
  Array.every(rows, (row) => row.length <= SLACK_NATIVE_TABLE_MAX_COLUMNS) &&
  Number.sumAll(Array.map(Array.flatten(rows), (cell) => cell.length)) <=
    SLACK_NATIVE_TABLE_MAX_CHARS &&
  Array.some(Array.flatten(rows), String.isNonEmpty);

export const nativeTable = (table: JSONContent) => {
  const rows = Array.map(tableRows(table), (row) =>
    Array.map(row, (cell) => clipLine(cell, SLACK_NATIVE_TABLE_CELL_MAX_CHARS)),
  );
  const header = opensWithHeaderRow(table);
  const body = header ? Array.drop(rows, 1) : rows;
  const width = Option.getOrElse(Array.head(rows), Array.empty).length;

  return Option.map(
    Option.liftPredicate(rows, fitsNatively),
    (fitted): SlackTableBlock => ({
      type: "table",
      column_settings: Array.map(
        Array.makeBy(width, (column) => column),
        (column) => columnSetting(Array.map(body, (row) => row[column] ?? "")),
      ),
      rows: Array.map(fitted, (row, index) =>
        Array.map(row, header && index === 0 ? headerCell : rawCell),
      ),
    }),
  );
};
