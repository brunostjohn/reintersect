import type { JSONContent } from "@tiptap/core";
import { Array, Option, pipe, Schema, String } from "effect";
import { type TableCellAlign, TableCellAlignSchema } from "./attrs.ts";
import { type TableGridSlot, tableGrid } from "./grid.ts";
import { tableInlineText } from "./text.ts";

export type TableInlineRenderer = (paragraph: JSONContent) => string;

const MARKDOWN_CELL_BREAK = "<br>";

const ALIGN_SEPARATORS = {
  left: ":---",
  center: ":---:",
  right: "---:",
} satisfies Record<TableCellAlign, string>;

const escapeCellLines = (markdown: string) =>
  pipe(
    markdown.split("\n"),
    Array.map((line) => line.trim().replaceAll("|", "\\|")),
    Array.filter(String.isNonEmpty),
    Array.join(MARKDOWN_CELL_BREAK),
  );

const markdownCell = (cell: JSONContent, renderInline: TableInlineRenderer) =>
  pipe(
    cell.content ?? [],
    Array.map((paragraph) => escapeCellLines(renderInline(paragraph))),
    Array.filter(String.isNonEmpty),
    Array.join(MARKDOWN_CELL_BREAK),
  );

const columnSeparator = (slot: TableGridSlot) =>
  pipe(
    slot,
    Option.flatMap((cell) => Schema.decodeUnknownOption(TableCellAlignSchema)(cell.attrs?.align)),
    Option.match({ onNone: () => "---", onSome: (align) => ALIGN_SEPARATORS[align] }),
  );

const markdownRow = (cells: ReadonlyArray<string>) => `| ${Array.join(cells, " | ")} |`;

export const tableToMarkdown = (
  table: JSONContent,
  renderInline: TableInlineRenderer = tableInlineText,
) => {
  const renderSlots = (row: ReadonlyArray<TableGridSlot>) =>
    Array.map(row, (slot) =>
      Option.match(slot, {
        onNone: () => "",
        onSome: (cell) => markdownCell(cell, renderInline),
      }),
    );

  return Array.matchLeft(tableGrid(table), {
    onEmpty: () => "",
    onNonEmpty: (header, body) =>
      header.length === 0
        ? ""
        : Array.join(
            [
              markdownRow(renderSlots(header)),
              markdownRow(Array.map(header, columnSeparator)),
              ...Array.map(body, (row) => markdownRow(renderSlots(row))),
            ],
            "\n",
          ),
  });
};
