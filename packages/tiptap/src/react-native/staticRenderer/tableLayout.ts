import type { RenderableJSONContent } from "./types";
import { Array, Number, Option, pipe, Schema } from "effect";
import { TABLE_CELL_MIN_WIDTH, TableCellAlignSchema } from "#isomorphic/table/attrs.ts";
import { tableCellSpan, tableGrid } from "#isomorphic/table/grid.ts";
import { tableCellText } from "#isomorphic/table/text.ts";

const TABLE_NATIVE_COLUMN_MAX = 320;
const TABLE_AUTO_COLUMN_MAX = 360;

const CELL_FONT_SIZE = 15;
const HEADER_WEIGHT_FACTOR = 1.06;
const CELL_HORIZONTAL_PADDING = 24;
const CELL_SLACK = 6;
const NARROW_GLYPHS = /[\s.,:;'!|()[\]ijlfrtI1]/u;
const WIDE_GLYPHS = /[mwMW@%&]/u;
const CAPITAL_OR_DIGIT = /[A-Z0-9#]/u;
const WORD_BREAKS = /\s+/u;

const clampStoredWidth = Number.clamp({
  minimum: TABLE_CELL_MIN_WIDTH,
  maximum: TABLE_NATIVE_COLUMN_MAX,
});

const clampAutoWidth = Number.clamp({
  minimum: TABLE_CELL_MIN_WIDTH,
  maximum: TABLE_AUTO_COLUMN_MAX,
});

const decodeWidths = Schema.decodeUnknownOption(Schema.Array(Schema.Finite));

const decodeAlign = Schema.decodeUnknownOption(TableCellAlignSchema);

interface Origin {
  readonly cell: RenderableJSONContent;
  readonly row: number;
  readonly column: number;
}

interface TableLayoutCell {
  readonly kind: "cell";
  readonly key: string;
  readonly cell: RenderableJSONContent;
  readonly header: boolean;
  readonly align: Option.Option<typeof TableCellAlignSchema.Type>;
  readonly width: number;
}

interface TableLayoutGap {
  readonly kind: "covered" | "empty";
  readonly key: string;
  readonly header: boolean;
  readonly width: number;
}

export type TableLayoutSegment = TableLayoutCell | TableLayoutGap;

const indexes = (count: number) => (count > 0 ? Array.range(0, count - 1) : []);

const originKey = ({ row, column }: Pick<Origin, "row" | "column">) => `${row}:${column}`;

const isHeader = (cell: RenderableJSONContent) => cell.type === "tableHeader";

const tableOrigins = (
  table: RenderableJSONContent,
  grid: ReadonlyArray<ReadonlyArray<Option.Option<unknown>>>,
) =>
  Array.flatMap(grid, (slots, row) =>
    pipe(
      slots,
      Array.filterMap((slot, column) => Option.as(slot, column)),
      Array.zip(table.content?.[row]?.content ?? []),
      Array.map(([column, cell]) => ({ cell, row, column })),
    ),
  );

const coverage = (origins: ReadonlyArray<Origin>, rowCount: number) =>
  new Map(
    Array.flatMap(origins, (origin) => {
      const colspan = tableCellSpan(origin.cell.attrs?.colspan);
      const rowspan = Math.min(tableCellSpan(origin.cell.attrs?.rowspan), rowCount - origin.row);

      return Array.flatMap(indexes(rowspan), (rowOffset) =>
        Array.map(
          indexes(colspan),
          (columnOffset) =>
            [
              originKey({ row: origin.row + rowOffset, column: origin.column + columnOffset }),
              origin,
            ] as const,
        ),
      );
    }),
  );

const storedColumnWidths = (origins: ReadonlyArray<Origin>) =>
  new Map(
    pipe(
      origins,
      Array.flatMap(({ cell, column }) =>
        Option.match(decodeWidths(cell.attrs?.colwidth), {
          onNone: () => [],
          onSome: (widths) =>
            Array.map(
              widths,
              (width, offset) => [column + offset, clampStoredWidth(width)] as const,
            ),
        }),
      ),
      Array.reverse,
    ),
  );

const glyphEm = (glyph: string) => {
  if (NARROW_GLYPHS.test(glyph)) return 0.34;
  if (WIDE_GLYPHS.test(glyph)) return 0.86;
  if (CAPITAL_OR_DIGIT.test(glyph)) return 0.66;
  return 0.56;
};

const estimateTextWidth = (text: string, header: boolean) =>
  Array.reduce(Array.fromIterable(text), 0, (width, glyph) => width + glyphEm(glyph)) *
  CELL_FONT_SIZE *
  (header ? HEADER_WEIGHT_FACTOR : 1);

const cellWidth = (width: number) => Math.ceil(width + CELL_HORIZONTAL_PADDING + CELL_SLACK);

const autoWidth = (cell: RenderableJSONContent) => {
  const text = tableCellText(cell);
  const header = isHeader(cell);
  const longestWord = Array.reduce(text.split(WORD_BREAKS), 0, (widest, word) =>
    Math.max(widest, estimateTextWidth(word, header)),
  );

  return Math.max(
    clampAutoWidth(cellWidth(estimateTextWidth(text, header))),
    clampStoredWidth(cellWidth(longestWord)),
  );
};

const columnWidth =
  (origins: ReadonlyArray<Origin>, stored: ReadonlyMap<number, number>) => (column: number) =>
    Option.getOrElse(Option.fromNullable(stored.get(column)), () =>
      pipe(
        origins,
        Array.filter(
          (origin) => origin.column === column && tableCellSpan(origin.cell.attrs?.colspan) === 1,
        ),
        Array.map(({ cell }) => autoWidth(cell)),
        Array.reduce(TABLE_CELL_MIN_WIDTH, (widest, width) => Math.max(widest, width)),
      ),
    );

interface RowOptions {
  readonly row: number;
  readonly widths: ReadonlyArray<number>;
  readonly owners: ReadonlyMap<string, Origin>;
}

const segmentFor = ({ row, widths, owners }: RowOptions, column: number): TableLayoutSegment => {
  const key = originKey({ row, column });
  const width = widths[column] ?? TABLE_CELL_MIN_WIDTH;
  const owner = owners.get(key);

  if (!owner) return { kind: "empty", key, header: false, width };
  if (owner.row !== row) return { kind: "covered", key, header: isHeader(owner.cell), width };

  return {
    kind: "cell",
    key,
    cell: owner.cell,
    header: isHeader(owner.cell),
    align: decodeAlign(owner.cell.attrs?.align),
    width,
  };
};

const sameOwner =
  (owners: ReadonlyMap<string, Origin>, row: number) => (left: number, right: number) => {
    const owner = owners.get(originKey({ row, column: left }));
    return owner !== undefined && owner === owners.get(originKey({ row, column: right }));
  };

const rowSegments = (options: RowOptions) => {
  const continues = sameOwner(options.owners, options.row);

  return Array.reduce(
    indexes(options.widths.length),
    Array.empty<TableLayoutSegment>(),
    (segments, column) =>
      pipe(
        Array.last(segments),
        Option.filter(() => column > 0 && continues(column - 1, column)),
        Option.match({
          onNone: () => [...segments, segmentFor(options, column)],
          onSome: (last) => [
            ...segments.slice(0, -1),
            { ...last, width: last.width + (options.widths[column] ?? TABLE_CELL_MIN_WIDTH) },
          ],
        }),
      ),
  );
};

export const tableLayout = (table: RenderableJSONContent) => {
  const grid = tableGrid(table);
  const origins = tableOrigins(table, grid);
  const owners = coverage(origins, grid.length);
  const widths = Array.map(
    indexes(grid[0]?.length ?? 0),
    columnWidth(origins, storedColumnWidths(origins)),
  );

  return {
    width: Number.sumAll(widths),
    rows: Array.map(grid, (_, row) => ({
      key: String(row),
      segments: rowSegments({ row, widths, owners }),
    })),
  };
};
