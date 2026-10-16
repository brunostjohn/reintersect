import { Array, HashMap, Option, pipe, Record, Schema } from "effect";
import { MenuItemAttrSchema } from "./button.ts";
import { normalizedLabel } from "./text.ts";
import {
  AppPersonSchema,
  audienceField,
  ChipLabelSchema,
  ColumnLabelSchema,
  HttpsUrlSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  KeySchema,
  numberDisplayFields,
  numberDisplayIssue,
  PersonSchema,
  ShortLabelSchema,
  StatusStateSchema,
  TitleSchema,
  ToneSchema,
} from "./vocabulary.ts";

export const TABLE_UI_MAX_COLUMNS = 12;
export const TABLE_UI_MAX_ROWS = 200;
export const TABLE_UI_MAX_MENU_ITEMS = 12;
export const TABLE_UI_TEXT_MAX_LENGTH = 280;

export const TableColumnKindSchema = Schema.Literal(
  "text",
  "number",
  "status",
  "person",
  "time",
  "badge",
  "link",
);

const TextCellSchema = Schema.String.pipe(Schema.maxLength(TABLE_UI_TEXT_MAX_LENGTH));
const StatusCellSchema = Schema.Struct({
  state: StatusStateSchema,
  label: Schema.optional(ChipLabelSchema),
});
const TimeCellSchema = Schema.Union(IsoDateSchema, IsoDateTimeSchema);
const BadgeCellSchema = Schema.Struct({
  label: ChipLabelSchema,
  tone: Schema.optional(ToneSchema),
});
const LinkCellSchema = Schema.Struct({ label: ShortLabelSchema, href: HttpsUrlSchema });

type CellCheck = (value: unknown) => boolean;

const cellChecks = (isPerson: CellCheck) =>
  ({
    text: Schema.is(TextCellSchema),
    number: Schema.is(Schema.Finite),
    status: Schema.is(StatusCellSchema),
    person: isPerson,
    time: Schema.is(TimeCellSchema),
    badge: Schema.is(BadgeCellSchema),
    link: Schema.is(LinkCellSchema),
  }) satisfies { readonly [Kind in typeof TableColumnKindSchema.Type]: CellCheck };

const cellValueSchema = <A, I>(person: Schema.Schema<A, I>) =>
  Schema.Union(
    TextCellSchema,
    Schema.Finite,
    StatusCellSchema,
    LinkCellSchema,
    person,
    BadgeCellSchema,
  );

export const TableCellValueSchema = cellValueSchema(PersonSchema);

export const AppTableCellValueSchema = cellValueSchema(AppPersonSchema);

const TableColumnSchema = Schema.Struct({
  key: KeySchema,
  label: ColumnLabelSchema,
  kind: TableColumnKindSchema,
  sortable: Schema.optional(Schema.Boolean),
  ...numberDisplayFields,
}).pipe(
  Schema.filter(
    ({ kind, format, unit, currency }) =>
      kind === "number" ||
      (format === undefined && unit === undefined && currency === undefined) ||
      "Only number columns take a number format",
  ),
  Schema.filter(numberDisplayIssue),
);

export type TableColumn = typeof TableColumnSchema.Type;

interface TableShape {
  readonly columns: ReadonlyArray<TableColumn>;
  readonly rows: ReadonlyArray<{
    readonly key: string;
    readonly cells: Record.ReadonlyRecord<string, unknown>;
  }>;
}

interface CellIssuesOptions {
  readonly checks: ReturnType<typeof cellChecks>;
  readonly columns: HashMap.HashMap<string, TableColumn>;
  readonly row: TableShape["rows"][number];
  readonly index: number;
}

const cellIssues = ({ checks, columns, row, index }: CellIssuesOptions) =>
  Array.filterMap(Record.toEntries(row.cells), ([key, value]) =>
    Option.match(HashMap.get(columns, key), {
      onNone: () => Option.some(`Row ${index} has a cell for unknown column ${key}`),
      onSome: ({ kind }) =>
        checks[kind](value)
          ? Option.none()
          : Option.some(`Row ${index} cell ${key} must be a ${kind} value`),
    }),
  );

const tableIssues =
  (checks: ReturnType<typeof cellChecks>) =>
  ({ columns, rows }: TableShape) => {
    const columnsByKey = HashMap.fromIterable(Array.map(columns, (column) => [column.key, column]));
    const uniqueKeys = (keys: ReadonlyArray<string>) => Array.dedupe(keys).length === keys.length;

    return pipe(
      [
        ...(uniqueKeys(Array.map(columns, ({ key }) => key)) ? [] : ["Column keys must be unique"]),
        ...(uniqueKeys(Array.map(columns, ({ label }) => normalizedLabel(label)))
          ? []
          : ["Column labels must be unique"]),
        ...(uniqueKeys(Array.map(rows, ({ key }) => key)) ? [] : ["Row keys must be unique"]),
        ...Array.flatMap(rows, (row, index) =>
          cellIssues({ checks, columns: columnsByKey, row, index }),
        ),
      ],
      Array.head,
      Option.getOrElse((): true | string => true),
    );
  };

const tableStruct = <A, I>(person: Schema.Schema<A, I>) =>
  Schema.Struct({
    ...audienceField,
    label: TitleSchema,
    columns: Schema.Array(TableColumnSchema).pipe(
      Schema.minItems(1),
      Schema.maxItems(TABLE_UI_MAX_COLUMNS),
    ),
    rows: Schema.Array(
      Schema.Struct({
        key: KeySchema,
        cells: Schema.Record({ key: KeySchema, value: cellValueSchema(person) }),
        href: Schema.optional(HttpsUrlSchema),
        menu: Schema.optional(
          Schema.Array(MenuItemAttrSchema).pipe(Schema.maxItems(TABLE_UI_MAX_MENU_ITEMS)),
        ),
      }),
    ).pipe(Schema.maxItems(TABLE_UI_MAX_ROWS)),
    pageSize: Schema.optional(Schema.Literal(10, 25, 50)),
  });

export const TableAttrsSchema = tableStruct(PersonSchema).pipe(
  Schema.filter(tableIssues(cellChecks(Schema.is(PersonSchema)))),
);

export const AppTableAttrsSchema = tableStruct(AppPersonSchema).pipe(
  Schema.filter(tableIssues(cellChecks(Schema.is(AppPersonSchema)))),
);

export type TableColumnKind = typeof TableColumnKindSchema.Type;
export type TableCellValue = typeof TableCellValueSchema.Type;
export type TableAttrs = typeof TableAttrsSchema.Type;
export type AppTableCellValue = typeof AppTableCellValueSchema.Type;
export type AppTableAttrs = typeof AppTableAttrsSchema.Type;
