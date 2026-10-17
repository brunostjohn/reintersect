import type { AST } from "@reintersect/database/zero/internals";
import { asQueryInternals } from "@reintersect/database/zero/internals";
import { Array, Order } from "effect";
import { describe, expect, it } from "vitest";
import {
  type NamedQueryDefinition,
  namedQueryDefinitions,
  QUERY_DEFINITIONS,
  queryAliasOf,
  registeredQueryNames,
  sampledQueryAsts,
} from "#__test__/queryFanout";
import { builder } from "#builder";
import { queries } from "#queries/index";

type Condition = NonNullable<AST["where"]>;

const conditionNotExists = (
  condition: Condition | undefined,
  path: string,
): ReadonlyArray<string> => {
  if (condition === undefined || condition.type === "simple") return [];
  if (condition.type !== "correlatedSubquery") {
    return Array.flatMap(condition.conditions, (child) => conditionNotExists(child, path));
  }

  const { subquery } = condition.related;
  const here = `${path}>${queryAliasOf(subquery)}`;

  return [...(condition.op === "NOT EXISTS" ? [here] : []), ...astNotExists(subquery, here)];
};

const astNotExists = (ast: AST, path: string): ReadonlyArray<string> => [
  ...conditionNotExists(ast.where, path),
  ...Array.flatMap(ast.related ?? [], ({ subquery }) =>
    astNotExists(subquery, `${path}.${queryAliasOf(subquery)}`),
  ),
];

const queryNotExists = (named: NamedQueryDefinition) =>
  Array.dedupe(
    Array.flatMap(Array.getRights(sampledQueryAsts(named)), (ast) =>
      Array.map(astNotExists(ast, ast.table), (path) => `${named.name} ${path}`),
    ),
  );

describe("client-safe exists guard", () => {
  const definitions = namedQueryDefinitions(QUERY_DEFINITIONS, []);

  it("covers every registered query", () => {
    expect(
      Array.sort(
        Array.map(definitions, ({ name }) => name),
        Order.string,
      ),
    ).toStrictEqual(Array.sort(registeredQueryNames(queries), Order.string));
  });

  it("finds a negated exists at any depth", () => {
    const negated = builder.teamMessageBoardPost.related("team", (team) =>
      team.where(({ exists, not }) => not(exists("teamMembers"))),
    );

    expect(astNotExists(asQueryInternals(negated).ast, "teamMessageBoardPost")).toStrictEqual([
      "teamMessageBoardPost.team>teamMembers",
    ]);
  });

  it("never sends a query the Zero client can't build, so no query negates an exists", () => {
    expect(Array.flatMap(definitions, queryNotExists)).toStrictEqual([]);
  });
});
