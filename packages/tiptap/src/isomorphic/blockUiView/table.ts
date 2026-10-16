import type { StatusState, TableCellValue, TableColumnKind } from "#isomorphic/blockUi/index.ts";
import type {
  StackedTableField,
  StackedTableRow,
  TableCellView,
  TableColumn,
  TableRow,
  TableSort,
} from "./types.ts";
import { Array, Match, Option, Order, Predicate, pipe, Record } from "effect";
import { formatBlockNumber } from "./number.ts";
import { statusText } from "./status.ts";

export const DEFAULT_PAGE_SIZE = 10;

export const TABLE_STACK_BELOW_PX = 400;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;

const EMPTY: TableCellView = { kind: "empty" };

const STATUS_RANK = {
  failure: 0,
  blocked: 1,
  warning: 2,
  running: 3,
  queued: 4,
  neutral: 5,
  success: 6,
  done: 7,
  skipped: 8,
  cancelled: 9,
} as const satisfies { readonly [State in StatusState]: number };

const COLLATOR = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

const textView = (kind: TableColumnKind, text: string): TableCellView =>
  kind === "time" && !Number.isNaN(Date.parse(text))
    ? { kind: "time", datetime: text, dateOnly: ISO_DATE.test(text) }
    : { kind: "text", text };

export const cellView = (kind: TableColumnKind, value: TableCellValue | undefined) =>
  Match.value(value).pipe(
    Match.when(Match.undefined, () => EMPTY),
    Match.when(Match.number, (number): TableCellView => ({ kind: "number", value: number })),
    Match.when(Match.string, (text) => textView(kind, text)),
    Match.when(
      { state: Match.string },
      ({ state, label }): TableCellView => ({ kind: "status", state, label }),
    ),
    Match.when({ name: Match.string }, (person): TableCellView => ({ kind: "person", person })),
    Match.when(
      { href: Match.string },
      ({ label, href }): TableCellView => ({ kind: "link", label, href }),
    ),
    Match.orElse(({ label, tone }): TableCellView => ({ kind: "badge", label, tone })),
  );

export const rowCell = (row: TableRow, column: TableColumn) =>
  cellView(column.kind, Option.getOrUndefined(Record.get(row.cells, column.key)));

export const cellText = (view: TableCellView) =>
  Match.value(view).pipe(
    Match.discriminatorsExhaustive("kind")({
      empty: () => "",
      text: ({ text }) => text,
      number: ({ value }) => String(value),
      status: ({ state, label }) => statusText({ state, label }).visible,
      person: ({ person }) => person.name,
      time: ({ datetime }) => datetime,
      badge: ({ label }) => label,
      link: ({ label }) => label,
    }),
  );

type SortKey = string | number;

const sortKeyOf = (view: TableCellView) =>
  Option.fromNullable(
    Match.value(view).pipe(
      Match.discriminatorsExhaustive("kind")({
        empty: (): SortKey | undefined => undefined,
        text: ({ text }) => text,
        number: ({ value }) => value,
        status: ({ state }) => STATUS_RANK[state],
        person: ({ person }) => person.name,
        time: ({ datetime }) => Date.parse(datetime),
        badge: ({ label }) => label,
        link: ({ label }) => label,
      }),
    ),
  );

const KEY_ORDER = Order.make<SortKey>((left, right) => {
  if (Predicate.isNumber(left) && Predicate.isNumber(right)) return Order.number(left, right);
  if (Predicate.isNumber(left)) return -1;
  if (Predicate.isNumber(right)) return 1;

  return Order.number(COLLATOR.compare(left, right), 0);
});

const presentFirst = (direction: TableSort["direction"]) =>
  Order.make<Option.Option<SortKey>>((left, right) =>
    Option.match(left, {
      onNone: () => (Option.isNone(right) ? 0 : 1),
      onSome: (leftKey) =>
        Option.match(right, {
          onNone: () => -1,
          onSome: (rightKey) =>
            direction === "ascending" ? KEY_ORDER(leftKey, rightKey) : KEY_ORDER(rightKey, leftKey),
        }),
    }),
  );

interface SortRowsOptions {
  readonly rows: ReadonlyArray<TableRow>;
  readonly columns: ReadonlyArray<TableColumn>;
  readonly sort: TableSort | undefined;
}

export const sortRows = ({ rows, columns, sort }: SortRowsOptions) =>
  pipe(
    Option.fromNullable(sort),
    Option.flatMap(({ key, direction }) =>
      pipe(
        Array.findFirst(columns, (column) => column.key === key),
        Option.map((column) =>
          Array.sort(
            rows,
            Order.mapInput(presentFirst(direction), (row: TableRow) =>
              sortKeyOf(rowCell(row, column)),
            ),
          ),
        ),
      ),
    ),
    Option.getOrElse(() => rows),
  );

export const nextSort = (current: TableSort | undefined, key: string): TableSort | undefined => {
  if (current?.key !== key) return { key, direction: "ascending" };
  if (current.direction === "ascending") return { key, direction: "descending" };

  return undefined;
};

export const pageCount = (total: number, pageSize: number) =>
  Math.max(1, Math.ceil(total / pageSize));

interface PageOfOptions<Row> {
  readonly rows: ReadonlyArray<Row>;
  readonly page: number;
  readonly pageSize: number;
}

export const pageOf = <Row>({ rows, page, pageSize }: PageOfOptions<Row>) =>
  rows.slice(page * pageSize, (page + 1) * pageSize);

export const isNumericColumn = ({ kind }: TableColumn) => kind === "number";

export const columnAlign = (column: TableColumn) => (isNumericColumn(column) ? "end" : "start");

export const isTableStacked = (width: number) => width < TABLE_STACK_BELOW_PX;

export interface NumberCellTextOptions {
  readonly value: number;
  readonly column: TableColumn;
  readonly hydrated: boolean;
}

export const numberCellText = ({ value, column, hydrated }: NumberCellTextOptions) =>
  formatBlockNumber({
    value,
    format: column.format,
    unit: column.unit,
    currency: column.currency,
    density: "full",
    hydrated,
  });

export interface StackedTableRowsOptions {
  readonly columns: ReadonlyArray<TableColumn>;
  readonly rows: ReadonlyArray<TableRow>;
}

export const stackedTableRows = ({ columns, rows }: StackedTableRowsOptions) =>
  Option.match(Array.head(columns), {
    onNone: (): ReadonlyArray<StackedTableRow> => [],
    onSome: (titleColumn) =>
      Array.map(
        rows,
        (row): StackedTableRow => ({
          key: row.key,
          titleColumn,
          title: rowCell(row, titleColumn),
          fields: Array.filterMap(Array.drop(columns, 1), (column) =>
            Option.liftPredicate(
              { column, view: rowCell(row, column) } satisfies StackedTableField,
              ({ view }) => view.kind !== "empty",
            ),
          ),
          href: row.href,
          menu: row.menu,
        }),
      ),
  });
