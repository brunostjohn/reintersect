import type { MenuItemProps } from "./menu";
import type {
  AudienceProps,
  DateValue,
  NumberDisplayProps,
  PersonSpec,
  StatusSpec,
  Tone,
} from "./vocabulary";
import { Array, Record } from "effect";
import { audienceAttr, catalogElement } from "./element";
import { menuItemAttrs } from "./menu";

export type TableColumnKind = "text" | "number" | "status" | "person" | "time" | "badge" | "link";

interface ColumnBase<Key extends string, Kind extends TableColumnKind> {
  readonly key: Key;
  readonly label: string;
  readonly kind: Kind;
  readonly sortable?: boolean;
}

interface NoNumberDisplay {
  readonly format?: never;
  readonly unit?: never;
  readonly currency?: never;
}

export type TableColumn<
  Key extends string = string,
  Kind extends TableColumnKind = TableColumnKind,
> = Kind extends "number"
  ? ColumnBase<Key, Kind> & NumberDisplayProps
  : ColumnBase<Key, Kind> & NoNumberDisplay;

export interface BadgeCell {
  readonly label: string;
  readonly tone?: Tone;
}

export interface LinkCell {
  readonly label: string;
  readonly href: string;
}

interface CellValues {
  readonly text: string;
  readonly number: number;
  readonly status: StatusSpec;
  readonly person: PersonSpec;
  readonly time: DateValue;
  readonly badge: BadgeCell;
  readonly link: LinkCell;
}

export interface TableRow<C extends TableColumn> {
  readonly key: string;
  readonly cells: { readonly [Column in C as Column["key"]]?: CellValues[Column["kind"]] };
  readonly href?: string;
  readonly menu?: ReadonlyArray<MenuItemProps>;
}

export interface TableProps<C extends TableColumn> extends AudienceProps {
  readonly label: string;
  readonly columns: ReadonlyArray<C>;
  readonly rows: ReadonlyArray<TableRow<NoInfer<C>>>;
  readonly pageSize?: 10 | 25 | 50;
}

export interface ChartSeries {
  readonly name: string;
  readonly points: ReadonlyArray<{ readonly label: string; readonly value: number }>;
}

interface ChartBase extends AudienceProps {
  readonly kind: "bar" | "line" | "area" | "donut";
  readonly title: string;
  readonly series: ReadonlyArray<ChartSeries>;
}

export type ChartProps = ChartBase & NumberDisplayProps;

const rowAttrs = (row: TableRow<TableColumn>) => ({
  cells: Record.map(row.cells, (value) => (value instanceof Date ? value.toISOString() : value)),
  href: row.href,
  key: row.key,
  menu: row.menu === undefined ? undefined : Array.map(row.menu, menuItemAttrs),
});

export const Table = <const C extends TableColumn>({
  audience,
  columns,
  label,
  pageSize,
  rows,
}: TableProps<C>) =>
  catalogElement("uiTable", {
    audience: audienceAttr(audience),
    columns,
    label,
    pageSize,
    rows: Array.map(rows, rowAttrs),
  });

export const Chart = ({ audience, currency, format, kind, series, title, unit }: ChartProps) =>
  catalogElement("uiChart", {
    audience: audienceAttr(audience),
    currency,
    format,
    kind,
    series,
    title,
    unit,
  });
