import { Schema } from "effect";

export const TABLE_NODE_TYPES = ["table", "tableRow", "tableHeader", "tableCell"] as const;
export const TABLE_MAX_COLUMNS = 20;
export const TABLE_MAX_ROWS = 200;
export const TABLE_CELL_SPAN_MAX = 20;
export const TABLE_COLWIDTH_MIN = 40;
export const TABLE_COLWIDTH_MAX = 1200;
export const TABLE_CELL_MIN_WIDTH = 64;

export const TableCellSpanSchema = Schema.Int.pipe(Schema.between(1, TABLE_CELL_SPAN_MAX));

export const TableColumnWidthsSchema = Schema.NullOr(
  Schema.Array(Schema.Int.pipe(Schema.between(TABLE_COLWIDTH_MIN, TABLE_COLWIDTH_MAX))),
);

export const TableCellAlignSchema = Schema.Literal("left", "center", "right");

export type TableCellAlign = typeof TableCellAlignSchema.Type;

interface ColumnWidthSpan {
  readonly colspan?: unknown;
  readonly colwidth?: ReadonlyArray<unknown> | null;
}

export const columnWidthsMatchSpan = ({ colspan = 1, colwidth }: ColumnWidthSpan) =>
  colwidth === undefined || colwidth === null || colwidth.length === colspan;

export const TableCellAttrsSchema = Schema.Struct({
  colspan: Schema.optional(TableCellSpanSchema),
  rowspan: Schema.optional(TableCellSpanSchema),
  colwidth: Schema.optional(TableColumnWidthsSchema),
  align: Schema.optional(Schema.NullOr(TableCellAlignSchema)),
}).pipe(
  Schema.filter(
    (attrs) => columnWidthsMatchSpan(attrs) || "Column widths must list one width per column",
  ),
);

export const decodeTableCellAttrs = (attrs: unknown) =>
  Schema.decodeUnknownEither(TableCellAttrsSchema)(attrs ?? {});
