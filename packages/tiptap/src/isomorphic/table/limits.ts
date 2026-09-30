import type { JSONContent } from "@tiptap/core";
import { Array, Either, Match, Number, ParseResult } from "effect";
import { getMatchingNodes } from "#isomorphic/contentHelpers.ts";
import {
  decodeTableCellAttrs,
  TABLE_CELL_SPAN_MAX,
  TABLE_COLWIDTH_MAX,
  TABLE_COLWIDTH_MIN,
  TABLE_MAX_COLUMNS,
  TABLE_MAX_ROWS,
} from "./attrs.ts";
import { tableCellSpan, tableColumnCount, tableRowCells } from "./grid.ts";

const TOO_MANY_ROWS = `Tables can have at most ${TABLE_MAX_ROWS} rows`;
const TOO_MANY_COLUMNS = `Tables can have at most ${TABLE_MAX_COLUMNS} columns`;
const INVALID_SPAN = `Table cells can span 1 to ${TABLE_CELL_SPAN_MAX} rows or columns`;
const INVALID_COLUMN_WIDTH = `Table column widths must be whole pixels from ${TABLE_COLWIDTH_MIN} to ${TABLE_COLWIDTH_MAX}, one per column`;
const INVALID_ALIGN = "Table cell alignment must be left, center or right";
const INVALID_CELL_ATTRS = "Table cell attributes are invalid";

const spannedWidth = (cells: ReadonlyArray<JSONContent>) =>
  Number.sumAll(Array.map(cells, (cell) => tableCellSpan(cell.attrs?.colspan)));

export const tableShapeIssues = (table: JSONContent): ReadonlyArray<string> => {
  const rows = tableRowCells(table);

  if (rows.length > TABLE_MAX_ROWS) return [TOO_MANY_ROWS];
  if (Array.some(rows, (cells) => spannedWidth(cells) > TABLE_MAX_COLUMNS)) {
    return [TOO_MANY_COLUMNS];
  }

  return tableColumnCount(table) > TABLE_MAX_COLUMNS ? [TOO_MANY_COLUMNS] : [];
};

const cellAttrsIssue = ({ _tag, path }: ParseResult.ArrayFormatterIssue) =>
  Match.value(path[0]).pipe(
    Match.when(Match.is("colspan", "rowspan"), () => INVALID_SPAN),
    Match.when("colwidth", () => INVALID_COLUMN_WIDTH),
    Match.when("align", () => INVALID_ALIGN),
    Match.orElse(() => (_tag === "Refinement" ? INVALID_COLUMN_WIDTH : INVALID_CELL_ATTRS)),
  );

const cellIssues = (cell: JSONContent) =>
  Either.match(decodeTableCellAttrs(cell.attrs), {
    onLeft: (error) => Array.map(ParseResult.ArrayFormatter.formatErrorSync(error), cellAttrsIssue),
    onRight: () => [],
  });

export const tableLimitIssues = (content: JSONContent) =>
  Array.dedupe([
    ...Array.flatMap(getMatchingNodes(content, "table"), tableShapeIssues),
    ...Array.flatMap(getMatchingNodes(content, ["tableCell", "tableHeader"]), cellIssues),
  ]);
