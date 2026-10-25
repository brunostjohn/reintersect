import type { AST } from "@reintersect/database/zero/internals";
import { Array, Option, Order } from "effect";
import { describe, expect, it } from "vitest";
import { queryRelations } from "#__test__/index";
import {
  edgePath,
  type NamedQueryDefinition,
  namedQueryDefinitions,
  pinsOneParentRow,
  QUERY_DEFINITIONS,
  queryEdges,
  registeredQueryNames,
  sampledQueryAsts,
  unbuildableQueries,
} from "#__test__/queryFanout";
import { appStreamQueries } from "#queries/appStreams";
import { circleChatQueries } from "#queries/circleChat";
import { queries } from "#queries/index";

const CARD_TABLE = "conversationCard";

const CTX = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const PAGE = { dir: "backward", limit: 50, start: null } as const;

const RESIDUAL_CARD_PATHS: ReadonlyArray<string> = [
  "fileUpload>comment>post>card",
  "appStreamLogEntry>post>card",
  "activityItem.card",
  "conversationStatusChange>card",
  "conversationStatusChange.card",
  "conversationCard.statusChanges.card",
];

interface CardHop {
  readonly cardPath: string;
  readonly manyRowHop: string;
}

const cardHops = (
  node: AST,
  path: string,
  manyRowHop: Option.Option<string>,
): ReadonlyArray<CardHop> =>
  Array.flatMap(queryEdges(node), (edge) => {
    const child = edge.subquery.subquery;
    const hop = edgePath(path, edge);
    const next = Option.orElse(manyRowHop, () =>
      pinsOneParentRow(node, edge) ? Option.none() : Option.some(hop),
    );
    const reached = Option.filter(next, () => child.table === CARD_TABLE);

    return [
      ...Option.toArray(Option.map(reached, (many) => ({ cardPath: hop, manyRowHop: many }))),
      ...cardHops(child, hop, next),
    ];
  });

const queryCardHops = (named: NamedQueryDefinition) =>
  Array.flatMap(Array.getRights(sampledQueryAsts(named)), (ast) =>
    cardHops(ast, ast.table, Option.none()),
  );

describe("conversation card fan-out guard", () => {
  const definitions = namedQueryDefinitions(QUERY_DEFINITIONS, []);
  const hops = Array.flatMap(definitions, queryCardHops);

  it("covers every registered query", () => {
    expect(
      Array.sort(
        Array.map(definitions, ({ name }) => name),
        Order.string,
      ),
    ).toStrictEqual(Array.sort(registeredQueryNames(queries), Order.string));
  });

  it("builds every registered query from sampled args", () => {
    expect(unbuildableQueries(definitions)).toStrictEqual([]);
  });

  it("never reaches a conversation card through a many-to-one hop outside the listed residuals", () => {
    expect(
      Array.dedupe(
        Array.map(
          Array.filter(hops, ({ cardPath }) => !RESIDUAL_CARD_PATHS.includes(cardPath)),
          ({ cardPath, manyRowHop }) => `${cardPath}: reached through ${manyRowHop}`,
        ),
      ),
    ).toStrictEqual([]);
  });

  it("keeps the residual list to paths that still exist", () => {
    const reached = Array.map(hops, ({ cardPath }) => cardPath);

    expect(Array.filter(RESIDUAL_CARD_PATHS, (path) => !reached.includes(path))).toStrictEqual([]);
  });

  it("reads stream and app-log cards per row, never through the message or log entry", () => {
    const stream = queryRelations(
      circleChatQueries.stream.fn({ args: { teamId: "team-1", ...PAGE }, ctx: CTX }),
    );
    const log = queryRelations(
      appStreamQueries.log.fn({ args: { teamId: "team-1", ...PAGE }, ctx: CTX }),
    );

    expect(stream).not.toContain("circleStreamEntry.message.post");
    expect(stream).toContain("circleStreamEntry.post.card");
    expect(log).toContain("appStreamLogEntry.post");
    expect(log).not.toContain("appStreamLogEntry.post.card");
  });
});
