import type { Query, ZeroSchema } from "@reintersect/database/zero";
import type { AST } from "@reintersect/database/zero/internals";
import { asQueryInternals } from "@reintersect/database/zero/internals";
import { Array, Option, Order } from "effect";
import { describe, expect, it } from "vitest";
import {
  edgePath,
  type NamedQueryDefinition,
  namedQueryDefinitions,
  pinsOneParentRow,
  QUERY_DEFINITIONS,
  type QueryEdge,
  queryEdges,
  registeredQueryNames,
  sampledQueryAsts,
  unbuildableQueries,
} from "#__test__/queryFanout";
import { builder } from "#builder";
import { appStreamsWithEventsSince } from "#helpers/turnState";
import { queries } from "#queries/index";

const TURN_STATE_TABLES: ReadonlyArray<string> = [
  "memberAgentConversationState",
  "teamMessageBoardPostCounts",
  "appStreamActivity",
  "teamHead",
  "teamMemberReadState",
  "memberPresence",
  "storyState",
  "memberStoryRead",
];

const HEAD_TABLE = "teamHead";

const HEAD_OWNER_TABLE = "team";

const HEAD_ROOTED_QUERIES: ReadonlyArray<string> = ["circles.discoverPage", "circles.discoverRow"];

const turnStateViolations = (
  node: AST,
  path: string,
  fanOut: Option.Option<string>,
): ReadonlyArray<string> =>
  Array.flatMap(queryEdges(node), (edge) => {
    const child = edge.subquery.subquery;
    const hop = edgePath(path, edge);
    const childFanOut = Option.orElse(fanOut, () =>
      pinsOneParentRow(node, edge) ? Option.none() : Option.some(hop),
    );

    if (!TURN_STATE_TABLES.includes(child.table)) {
      return turnStateViolations(child, hop, childFanOut);
    }

    return [
      ...Option.match(childFanOut, {
        onNone: () => [],
        onSome: (manyRowHop) => [`${hop}: reached through the many-row hop ${manyRowHop}`],
      }),
      ...Option.match(edge.join, {
        onNone: () => [],
        onSome: ({ flip, scalar }) =>
          flip === false && scalar !== true ? [] : [`${hop}: join is not { flip: false }`],
      }),
      ...(Array.isNonEmptyReadonlyArray(queryEdges(child)) ? [`${hop}: is not a leaf`] : []),
    ];
  });

const isOwnerEdge = ({ subquery, join }: QueryEdge) =>
  subquery.subquery.table === HEAD_OWNER_TABLE &&
  !Option.exists(join, ({ scalar }) => scalar === true);

const headRootViolations = (root: AST) => {
  const edges = queryEdges(root);
  const related = Array.filter(edges, ({ join }) => Option.isNone(join));
  const gates = Array.filter(edges, ({ join }) => Option.isSome(join));
  const shaped = related.length === 1 && gates.length === 1 && Array.every(edges, isOwnerEdge);

  return [
    ...(shaped
      ? []
      : [
          `${root.table}: must relate and gate only its ${HEAD_OWNER_TABLE}, once each, unscalared`,
        ]),
    ...turnStateViolations(root, root.table, Option.none()),
  ];
};

const rootViolations = (name: string, ast: AST) => {
  if (!TURN_STATE_TABLES.includes(ast.table)) {
    return turnStateViolations(ast, ast.table, Option.none());
  }

  if (ast.table === HEAD_TABLE && HEAD_ROOTED_QUERIES.includes(name)) {
    return headRootViolations(ast);
  }

  return [`queries ${ast.table} standalone`];
};

const queryViolations = (named: NamedQueryDefinition) =>
  Array.dedupe(
    Array.flatMap(Array.getRights(sampledQueryAsts(named)), (ast) =>
      Array.map(rootViolations(named.name, ast), (violation) => `${named.name} ${violation}`),
    ),
  );

const guardViolations = <
  TTable extends keyof TSchema["tables"] & string,
  TSchema extends ZeroSchema,
  TReturn,
>(
  query: Query<TTable, TSchema, TReturn>,
  name = "synthetic",
) => rootViolations(name, asQueryInternals(query).ast);

describe("turn-state fan-out guard rule", () => {
  it("allows app stream activity under app-stream-rooted and team-pinned hops", () => {
    expect(guardViolations(builder.appStream.related("activity"))).toStrictEqual([]);
    expect(
      guardViolations(
        builder.team.related("appStreams", (stream) => appStreamsWithEventsSince(stream, 0)),
      ),
    ).toStrictEqual([]);
  });

  it("rejects app stream activity and post counts under many-to-one hops", () => {
    expect(
      guardViolations(builder.actor.related("appStream", (stream) => stream.related("activity"))),
    ).toStrictEqual(["actor.appStream.activity: reached through the many-row hop actor.appStream"]);
    expect(
      guardViolations(builder.appStreamLogEntry.related("post", (post) => post.related("counts"))),
    ).toStrictEqual([
      "appStreamLogEntry.post.counts: reached through the many-row hop appStreamLogEntry.post",
    ]);
  });

  it("rejects children under app stream activity", () => {
    expect(
      guardViolations(
        builder.appStream.related("activity", (activity) => activity.related("appStream")),
      ),
    ).toStrictEqual(["appStream.activity: is not a leaf"]);
  });

  it("allows a member's story read mark under its story and rejects it under a many-to-one hop", () => {
    expect(
      guardViolations(
        builder.story.related("memberReads", (read) => read.where("memberId", "=", "member-1")),
      ),
    ).toStrictEqual([]);
    expect(
      guardViolations(
        builder.storyRevision.related("story", (story) => story.related("memberReads")),
      ),
    ).toStrictEqual([
      "storyRevision.story.memberReads: reached through the many-row hop storyRevision.story",
    ]);
  });

  it("allows the team head, read state and presence under rows that pin one owner", () => {
    expect(guardViolations(builder.team.related("head"))).toStrictEqual([]);
    expect(
      guardViolations(
        builder.teamMember
          .where("memberId", "=", "member-1")
          .related("team", (team) => team.related("head"))
          .related("readState"),
      ),
    ).toStrictEqual([]);
    expect(
      guardViolations(
        builder.team
          .whereExists("teamMembers", (membership) => membership.where("memberId", "=", "member-1"))
          .related("teamMembers", (membership) =>
            membership.where("memberId", "=", "member-1").related("readState"),
          ),
      ),
    ).toStrictEqual([]);
    expect(
      guardViolations(builder.member.where("organizationId", "=", "org-1").related("presence")),
    ).toStrictEqual([]);
  });

  it("rejects the team head, read state and presence under many-to-one hops", () => {
    expect(
      guardViolations(builder.teamMessageBoardPost.related("team", (team) => team.related("head"))),
    ).toStrictEqual([
      "teamMessageBoardPost.team.head: reached through the many-row hop teamMessageBoardPost.team",
    ]);
    expect(
      guardViolations(
        builder.teamMessageBoardPostComment.related("author", (author) =>
          author.related("member", (member) => member.related("presence")),
        ),
      ),
    ).toStrictEqual([
      "teamMessageBoardPostComment.author.member.presence: reached through the many-row hop teamMessageBoardPostComment.author",
    ]);
    expect(
      guardViolations(
        builder.teamMessageBoardPostCommentReaction.related("createdByTeamMember", (membership) =>
          membership.related("readState"),
        ),
      ),
    ).toStrictEqual([
      "teamMessageBoardPostCommentReaction.createdByTeamMember.readState: reached through the many-row hop teamMessageBoardPostCommentReaction.createdByTeamMember",
    ]);
    expect(
      guardViolations(
        builder.teamMember
          .where("memberId", "=", "member-1")
          .related("member", (member) => member.related("presence")),
      ),
    ).toStrictEqual([
      "teamMember.member.presence: reached through the many-row hop teamMember.member",
    ]);
  });

  it("roots discover on the team head only with one team gate and one team relation", () => {
    const discoverShape = builder.teamHead
      .whereExists("team", (team) => team.where("orgId", "=", "org-1"), { flip: true })
      .related("team", (team) => team.related("teamMembers"));

    expect(guardViolations(discoverShape, "circles.discoverPage")).toStrictEqual([]);
    expect(guardViolations(discoverShape, "circles.discoverRow")).toStrictEqual([]);
    expect(guardViolations(discoverShape)).toStrictEqual(["queries teamHead standalone"]);
    expect(guardViolations(builder.teamHead.related("team"), "circles.discoverPage")).toStrictEqual(
      ["teamHead: must relate and gate only its team, once each, unscalared"],
    );
  });
});

describe("turn-state fan-out guard", () => {
  const definitions = namedQueryDefinitions(QUERY_DEFINITIONS, []);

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

  it("reaches the side tables only through single-row hops, as unflipped leaves", () => {
    expect(Array.flatMap(definitions, queryViolations)).toStrictEqual([]);
  });
});
