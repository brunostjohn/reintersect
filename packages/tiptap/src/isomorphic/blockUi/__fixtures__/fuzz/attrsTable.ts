import type { AttrsGenerator } from "./attrsShared.ts";
import type { NumberDisplayDraft } from "./numbers.ts";
import type { FuzzRun } from "./run.ts";
import { Array, Number, Option, Record } from "effect";
import {
  CHART_DONUT_MAX_POINTS,
  CHART_MAX_POINTS,
  CHART_MAX_SERIES,
  TABLE_UI_MAX_COLUMNS,
  TABLE_UI_MAX_MENU_ITEMS,
  TABLE_UI_MAX_ROWS,
  TABLE_UI_TEXT_MAX_LENGTH,
  TableColumnKindSchema,
} from "#isomorphic/blockUi/attrs/index.ts";
import { menuItems } from "./attrsInteractive.ts";
import {
  CHIP,
  COLUMN,
  compact,
  maybe,
  person,
  SHORT,
  state,
  TITLE,
  times,
  tone,
  uniqueLabels,
} from "./attrsShared.ts";
import { numberDisplay, numberFor } from "./numbers.ts";

type ColumnKind = typeof TableColumnKindSchema.Type;

interface TableColumnDraft extends NumberDisplayDraft {
  readonly key: string;
  readonly kind: ColumnKind;
  readonly plain: boolean;
}

const NO_DISPLAY: NumberDisplayDraft = {
  format: undefined,
  unit: undefined,
  currency: undefined,
};

const CELL_VALUES: {
  readonly [Kind in ColumnKind]: (run: FuzzRun, column: TableColumnDraft) => unknown;
} = {
  text: (run) =>
    run.chaos && run.rng.chance(0.3)
      ? run.text.prose(TABLE_UI_TEXT_MAX_LENGTH, "units")
      : run.text.value(TABLE_UI_TEXT_MAX_LENGTH, "units"),
  number: (run, { format }) => numberFor(run, format),
  status: (run) =>
    compact({ state: state(run), label: maybe(run, 0.5, () => run.text.value(CHIP)) }),
  person: (run, { plain }) => (plain ? Record.remove(person(run), "href") : person(run)),
  time: (run) => run.text.date(run.rng.chance(0.3)),
  badge: (run) => compact({ label: run.text.tag(CHIP), tone: maybe(run, 0.5, () => tone(run)) }),
  link: (run) => ({ label: run.text.label(SHORT), href: run.text.url("rows") }),
};

const fitByBytes = <A>(items: ReadonlyArray<A>, budget: number) => {
  const ends = Array.scan(items, 0, (bytes, item) => bytes + JSON.stringify(item).length).slice(1);

  return items.slice(
    0,
    Option.getOrElse(
      Array.findFirstIndex(ends, (end) => end > budget),
      () => items.length,
    ),
  );
};

const cellsOf = (run: FuzzRun, columns: ReadonlyArray<TableColumnDraft>) =>
  Object.fromEntries(
    Array.filterMap(columns, (column) =>
      run.chaos && run.rng.chance(0.15)
        ? Option.none()
        : Option.some([column.key, CELL_VALUES[column.kind](run, column)] as const),
    ),
  );

interface TableRowOptions {
  readonly run: FuzzRun;
  readonly columns: ReadonlyArray<TableColumnDraft>;
  readonly index: number;
  readonly linked: boolean;
}

const tableRow = ({ run, columns, index, linked }: TableRowOptions) =>
  compact({
    key: `r${index}`,
    cells: cellsOf(run, columns),
    href: linked ? maybe(run, 0.5, () => run.text.url("rows")) : undefined,
    menu: maybe(run, 0.15, () =>
      menuItems(run, run.chaos ? run.rng.pick([1, TABLE_UI_MAX_MENU_ITEMS]) : run.rng.int(2, 3)),
    ),
  });

const columnAttrs = (run: FuzzRun, columns: ReadonlyArray<TableColumnDraft>) =>
  Array.zipWith(
    columns,
    uniqueLabels(
      Array.map(columns, () => run.text.label(COLUMN)),
      COLUMN,
    ),
    ({ key, kind, format, unit, currency }, label) =>
      compact({
        key,
        label,
        kind,
        sortable: maybe(run, 0.4, () => run.rng.chance(0.6)),
        format,
        unit,
        currency,
      }),
  );

interface ColumnDraftOptions {
  readonly run: FuzzRun;
  readonly key: string;
  readonly kind: ColumnKind;
  readonly plain: boolean;
}

const columnDraft = ({ run, key, kind, plain }: ColumnDraftOptions): TableColumnDraft => ({
  key,
  kind,
  plain,
  ...(kind === "number" && run.rng.chance(run.chaos ? 0.8 : 0.6) ? numberDisplay(run) : NO_DISPLAY),
});

const UNLINKED_KINDS = Array.filter(TableColumnKindSchema.literals, (kind) => kind !== "link");

interface TableColumnOptions {
  readonly run: FuzzRun;
  readonly index: number;
  readonly linked: boolean;
}

const tableColumn = ({ run, index, linked }: TableColumnOptions) => {
  const plain = linked && index === 0;

  return columnDraft({
    run,
    key: run.text.key("c", index),
    kind: run.rng.pick(plain ? UNLINKED_KINDS : TableColumnKindSchema.literals),
    plain,
  });
};

const MAX_TABLE_KINDS: ReadonlyArray<ColumnKind> = ["number", "time"];

const maxRowsTable = (run: FuzzRun) => {
  const columns = Array.map(MAX_TABLE_KINDS, (kind, index) =>
    columnDraft({ run, key: `c${index}`, kind, plain: false }),
  );

  return {
    label: run.text.title(TITLE),
    columns: columnAttrs(run, columns),
    rows: times(TABLE_UI_MAX_ROWS, (index) => ({
      key: `r${index}`,
      cells: Object.fromEntries(
        Array.map(
          columns,
          (column) => [column.key, CELL_VALUES[column.kind](run, column)] as const,
        ),
      ),
    })),
    pageSize: run.rng.pick([10, 25, 50] as const),
  };
};

const tableAttrs: AttrsGenerator = ({ run }) => {
  if (run.claimMaxTable()) return maxRowsTable(run);

  const columnCount = run.chaos ? run.rng.pick([1, 2, 5, TABLE_UI_MAX_COLUMNS]) : run.rng.int(2, 5);
  const linked = run.rng.chance(run.chaos ? 0.5 : 0.3);
  const columns = Array.makeBy(columnCount, (index) => tableColumn({ run, index, linked }));
  const rowCount = run.chaos ? run.rng.pick([0, 1, 7, 60, TABLE_UI_MAX_ROWS]) : run.rng.int(2, 9);
  const rows = times(rowCount, (index) => tableRow({ run, columns, index, linked }));

  return compact({
    label: run.text.title(TITLE),
    columns: columnAttrs(run, columns),
    rows: fitByBytes(rows, Math.max(0, run.bytesLeft / (run.profile === "wide" ? 12 : 2))),
    pageSize: maybe(run, 0.3, () => run.rng.pick([10, 25, 50] as const)),
  });
};

const pointLabels = (run: FuzzRun, count: number) =>
  run.chaos
    ? uniqueLabels(
        Array.makeBy(count, () => run.text.chaos(COLUMN)),
        COLUMN,
      )
    : Array.makeBy(count, (index) => `${run.text.tag(20)} ${index + 1}`);

const seriesCountOf = (run: FuzzRun, donut: boolean) => {
  if (donut) return 1;

  return run.chaos ? run.rng.pick([1, 2, CHART_MAX_SERIES]) : run.rng.int(1, 2);
};

const positiveTotal = (values: ReadonlyArray<number>) =>
  Number.sumAll(values) > 0 ? values : [1, ...values.slice(1)];

interface SeriesValuesOptions {
  readonly run: FuzzRun;
  readonly count: number;
  readonly display: NumberDisplayDraft;
  readonly donut: boolean;
  readonly allZero: boolean;
}

const seriesValues = ({ run, count, display, donut, allZero }: SeriesValuesOptions) => {
  const values = Array.makeBy(count, () =>
    allZero ? 0 : numberFor(run, display.format, donut ? 0 : undefined),
  );

  return donut ? positiveTotal(values) : values;
};

const chartAttrs: AttrsGenerator = ({ run }) => {
  const kind = run.rng.pick(["bar", "line", "area", "donut"] as const);
  const donut = kind === "donut";
  const maxPoints = donut ? CHART_DONUT_MAX_POINTS : CHART_MAX_POINTS;
  const pointCount = run.chaos
    ? run.rng.pick([1, 2, maxPoints])
    : run.rng.int(3, Math.min(8, maxPoints));
  const labels = pointLabels(run, pointCount);
  const display = maybe(run, 0.5, () => numberDisplay(run)) ?? NO_DISPLAY;
  const allZero = !donut && run.chaos && run.rng.chance(0.15);
  const seriesCount = seriesCountOf(run, donut);
  const names = uniqueLabels(
    Array.makeBy(seriesCount, () => run.text.label(COLUMN)),
    COLUMN,
  );
  const series = Array.map(names, (name) => ({
    name,
    points: Array.zipWith(
      labels,
      seriesValues({ run, count: labels.length, display, donut, allZero }),
      (label, value) => ({ label, value }),
    ),
  }));

  return compact({
    kind,
    title: run.text.title(TITLE),
    format: display.format,
    unit: display.unit,
    currency: display.currency,
    series,
  });
};

export const TABLE_ATTRS: { readonly [name: string]: AttrsGenerator } = {
  uiTable: tableAttrs,
  uiChart: chartAttrs,
};
