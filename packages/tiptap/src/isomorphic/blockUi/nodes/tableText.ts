import { Array, Match, Option, pipe, Record } from "effect";
import {
  type ChartAttrs,
  ChartAttrsSchema,
  type NumberDisplay,
  type TableAttrs,
  TableAttrsSchema,
  type TableCellValue,
} from "#isomorphic/blockUi/attrs/index.ts";
import { formatBlockNumber } from "#isomorphic/blockUiView/number.ts";
import { leafText, STATUS_STATE_TEXT } from "./leafText.ts";

const markdownCell = (text: string) => text.replace(/\s+/gu, " ").replace(/\|/gu, "\\|").trim();

const markdownRow = (cells: ReadonlyArray<string>) =>
  `| ${Array.join(Array.map(cells, markdownCell), " | ")} |`;

const markdownTable = (header: ReadonlyArray<string>, rows: ReadonlyArray<ReadonlyArray<string>>) =>
  Array.join(
    [
      markdownRow(header),
      markdownRow(Array.map(header, () => "---")),
      ...Array.map(rows, markdownRow),
    ],
    "\n",
  );

const numberText = (value: number, display: NumberDisplay) =>
  formatBlockNumber({ ...display, value, density: "full", hydrated: false }).text;

const cellText = (value: TableCellValue, display: NumberDisplay) =>
  Match.value(value).pipe(
    Match.when(Match.string, (text) => text),
    Match.when(Match.number, (number) => numberText(number, display)),
    Match.when({ name: Match.string }, ({ name }) => name),
    Match.when({ href: Match.string }, ({ label, href }) => `[${label}](${href})`),
    Match.when({ state: Match.string }, ({ state, label }) => label ?? STATUS_STATE_TEXT[state]),
    Match.orElse(({ label }) => label),
  );

const tableText = ({ label, columns, rows }: TableAttrs) =>
  `${label}\n${markdownTable(
    Array.map(columns, (column) => column.label),
    Array.map(rows, ({ cells }) =>
      Array.map(columns, (column) =>
        pipe(
          Record.get(cells, column.key),
          Option.match({
            onNone: () => "",
            onSome: (value) =>
              cellText(value, {
                format: column.format,
                unit: column.unit,
                currency: column.currency,
              }),
          }),
        ),
      ),
    ),
  )}`;

const chartText = ({ title, format, unit, currency, series }: ChartAttrs) =>
  `${title}\n${markdownTable(
    ["Label", ...Array.map(series, ({ name }) => name)],
    Array.map(Array.unsafeGet(series, 0).points, ({ label }, index) => [
      label,
      ...Array.map(series, ({ points }) =>
        pipe(
          Array.get(points, index),
          Option.match({
            onNone: () => "",
            onSome: ({ value }) => numberText(value, { format, unit, currency }),
          }),
        ),
      ),
    ]),
  )}`;

export const uiTableText = leafText(TableAttrsSchema, tableText);
export const uiChartText = leafText(ChartAttrsSchema, chartText);
