import type { BlockTree, TreeNode } from "./types";
import { Array, Match, Number, Option, pipe, Record, Schema } from "effect";
import { blockUiIssueText } from "#blockCatalog";

type TreePath = ReadonlyArray<string | number>;

interface PercentValue {
  readonly value: number;
  readonly path: TreePath;
}

interface Located {
  readonly node: TreeNode;
  readonly path: TreePath;
}

const MetricSchema = Schema.Struct({
  value: Schema.Number,
  format: Schema.optional(Schema.String),
  delta: Schema.optional(
    Schema.Struct({ value: Schema.Number, percent: Schema.optional(Schema.Boolean) }),
  ),
});

const TableSchema = Schema.Struct({
  columns: Schema.Array(
    Schema.Struct({ key: Schema.String, format: Schema.optional(Schema.String) }),
  ),
  rows: Schema.Array(
    Schema.Struct({ cells: Schema.Record({ key: Schema.String, value: Schema.Unknown }) }),
  ),
});

const isPercent = (format: string | undefined) => format === "percent";

const isWhole = Schema.is(Schema.Int);

const looksWhole = ({ value }: PercentValue) => isWhole(value) && Math.abs(value) > 1;

const visit = (node: TreeNode, path: TreePath): ReadonlyArray<Located> => [
  { node, path },
  ...Array.flatMap(node.content ?? [], (child, index) => visit(child, [...path, "content", index])),
];

const metricPercents = ({ node, path }: Located) =>
  pipe(
    Schema.decodeUnknownOption(MetricSchema)(node.attrs ?? {}),
    Option.map(({ value, format, delta }) => [
      ...(isPercent(format) ? [{ value, path: [...path, "attrs", "value"] }] : []),
      ...Option.match(Option.fromNullable(delta), {
        onNone: () => [],
        onSome: (change) =>
          change.percent === true || isPercent(format)
            ? [{ value: change.value, path: [...path, "attrs", "delta", "value"] }]
            : [],
      }),
    ]),
    Option.getOrElse((): ReadonlyArray<PercentValue> => []),
  );

const tablePercents = ({ node, path }: Located) =>
  pipe(
    Schema.decodeUnknownOption(TableSchema)(node.attrs ?? {}),
    Option.map(({ columns, rows }) =>
      Array.flatMap(rows, ({ cells }, row) =>
        Array.filterMap(
          Array.filter(columns, ({ format }) => isPercent(format)),
          ({ key }) =>
            pipe(
              Record.get(cells, key),
              Option.filter(Number.isNumber),
              Option.map((value) => ({
                value,
                path: [...path, "attrs", "rows", row, "cells", key],
              })),
            ),
        ),
      ),
    ),
    Option.getOrElse((): ReadonlyArray<PercentValue> => []),
  );

const percentsOf = (located: Located) =>
  Match.value(located.node.type).pipe(
    Match.when("uiMetric", () => metricPercents(located)),
    Match.when("uiTable", () => tablePercents(located)),
    Match.orElse(() => []),
  );

const percentMessage = (value: number) =>
  `This percent is ${value * 100}%. Percent values are fractions, so ${value}% is ${value / 100}.`;

export const treeWarnings = (tree: BlockTree) =>
  pipe(
    Array.flatMap(tree.content, (node, index) => visit(node, ["content", index])),
    Array.flatMap(percentsOf),
    Array.filter(looksWhole),
    Array.map(({ value, path }) =>
      blockUiIssueText(tree, { path, message: percentMessage(value) }),
    ),
  );
