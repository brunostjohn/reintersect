import type { Query, ZeroSchema } from "@reintersect/database/zero";
import type { AST } from "@reintersect/database/zero/internals";
import { asQueryInternals } from "@reintersect/database/zero/internals";
import { Array } from "effect";

type Condition = NonNullable<AST["where"]>;

export interface QueryJoin {
  readonly path: string;
  readonly op: "EXISTS" | "NOT EXISTS";
  readonly flip: boolean | undefined;
  readonly scalar: boolean | undefined;
  readonly pins: ReadonlyArray<string>;
}

const SUBQUERY_ALIAS_PREFIX = /^zsubq_/;

const aliasOf = ({ alias, table }: AST) => (alias ?? table).replace(SUBQUERY_ALIAS_PREFIX, "");

const literalPins = (condition: Condition | undefined): ReadonlyArray<string> => {
  if (condition === undefined) return [];
  if (condition.type === "and") return Array.flatMap(condition.conditions, literalPins);
  if (condition.type !== "simple" || condition.op !== "=") return [];

  return condition.left.type === "column" && condition.right.type === "literal"
    ? [condition.left.name]
    : [];
};

const conditionJoins = (
  condition: Condition | undefined,
  path: string,
): ReadonlyArray<QueryJoin> => {
  if (condition === undefined || condition.type === "simple") return [];
  if (condition.type !== "correlatedSubquery") {
    return Array.flatMap(condition.conditions, (child) => conditionJoins(child, path));
  }

  const { subquery } = condition.related;
  const here = `${path}>${aliasOf(subquery)}`;

  return [
    {
      path: here,
      op: condition.op,
      flip: condition.flip,
      scalar: condition.scalar,
      pins: literalPins(subquery.where),
    },
    ...conditionJoins(subquery.where, here),
  ];
};

const astJoins = (ast: AST, path: string): ReadonlyArray<QueryJoin> => [
  ...conditionJoins(ast.where, path),
  ...Array.flatMap(ast.related ?? [], ({ subquery }) =>
    astJoins(subquery, `${path}.${aliasOf(subquery)}`),
  ),
];

const astRelations = (ast: AST, path: string): ReadonlyArray<string> =>
  Array.flatMap(ast.related ?? [], ({ subquery }) => {
    const here = `${path}.${aliasOf(subquery)}`;

    return [here, ...astRelations(subquery, here)];
  });

export const queryJoins = <
  TTable extends keyof TSchema["tables"] & string,
  TSchema extends ZeroSchema,
  TReturn,
>(
  query: Query<TTable, TSchema, TReturn>,
) => {
  const { ast } = asQueryInternals(query);

  return astJoins(ast, ast.table);
};

export const queryRelations = <
  TTable extends keyof TSchema["tables"] & string,
  TSchema extends ZeroSchema,
  TReturn,
>(
  query: Query<TTable, TSchema, TReturn>,
) => {
  const { ast } = asQueryInternals(query);

  return astRelations(ast, ast.table);
};
