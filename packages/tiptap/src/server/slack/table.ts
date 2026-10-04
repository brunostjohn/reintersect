import type { JSONContent } from "@tiptap/core";
import type { SlackRichTextElement } from "./types.ts";
import { Array, pipe, String } from "effect";
import { TABLE_TEXT_CELL_SEPARATOR, tableRowCells, tableRows } from "#isomorphic/index.ts";
import { rendered, textElement } from "./inline.ts";

export const SLACK_TABLE_MAX_ROWS = 50;

export const SLACK_TABLE_CELL_MAX_CHARS = 40;

const HEADER_RULE = "-";
const HEADER_RULE_JOIN = "-+-";
const ELLIPSIS = "…";

const clipCell = (text: string) =>
  text.length <= SLACK_TABLE_CELL_MAX_CHARS
    ? text
    : `${text.slice(0, SLACK_TABLE_CELL_MAX_CHARS - 1)}${ELLIPSIS}`;

const columnWidths = (rows: ReadonlyArray<ReadonlyArray<string>>) =>
  Array.reduce(rows, Array.empty<number>(), (widths, row) =>
    Array.map(row, (cell, column) => Math.max(widths[column] ?? 0, cell.length)),
  );

export const opensWithHeaderRow = (table: JSONContent) =>
  Array.match(tableRowCells(table), {
    onEmpty: () => false,
    onNonEmpty: ([first]) =>
      Array.isNonEmptyReadonlyArray(first) &&
      Array.every(first, ({ type }) => type === "tableHeader"),
  });

const hiddenRowsLine = (hidden: number) =>
  `${ELLIPSIS} ${hidden} more ${hidden === 1 ? "row" : "rows"}`;

export const tableElements = (table: JSONContent) => {
  const rows = tableRows(table);
  const shown = Array.map(Array.take(rows, SLACK_TABLE_MAX_ROWS), Array.map(clipCell));
  const widths = columnWidths(shown);
  const hidden = rows.length - shown.length;
  const clipped = Array.some(
    Array.flatten(rows),
    (cell) => cell.length > SLACK_TABLE_CELL_MAX_CHARS,
  );
  const line = (row: ReadonlyArray<string>) =>
    pipe(
      Array.map(widths, (width, column) => (row[column] ?? "").padEnd(width)),
      Array.join(TABLE_TEXT_CELL_SEPARATOR),
      String.trimEnd,
    );
  const rule = Array.join(
    Array.map(widths, (width) => HEADER_RULE.repeat(width)),
    HEADER_RULE_JOIN,
  );
  const lines = Array.flatMap(shown, (row, index) =>
    index === 0 && opensWithHeaderRow(table) ? [line(row), rule] : [line(row)],
  );
  const text = Array.join([...lines, ...(hidden > 0 ? [hiddenRowsLine(hidden)] : [])], "\n");

  return rendered<SlackRichTextElement>(
    Array.some(Array.flatten(shown), String.isNonEmpty)
      ? [{ type: "rich_text_preformatted", elements: [textElement(text)] }]
      : [],
    hidden > 0 || clipped ? ["table"] : [],
  );
};
