import type { Prisma } from "@reintersect/database";
import type { RegateScope, RegateSource, SourcesOfScopeOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Option, pipe } from "effect";
import { storyRowGate } from "#stories/write/passes";
import { STORY_REGATE_SOURCE_KINDS } from "./contract.ts";
import { RegateEntity } from "./types.ts";

const REGATE_SOURCE_SELECT = {
  id: true,
  storyId: true,
  organizationId: true,
  kind: true,
  sourceKey: true,
  gateKey: true,
  postId: true,
  callId: true,
  agentConversationId: true,
  post: { select: { teamId: true } },
  call: { select: { teamId: true } },
  decision: { select: { id: true, postId: true, post: { select: { teamId: true } } } },
} satisfies Prisma.StorySourceSelect;

type RegateSourceRow = Prisma.StorySourceGetPayload<{ select: typeof REGATE_SOURCE_SELECT }>;

const entityOf = (row: RegateSourceRow) =>
  Match.value(row.kind).pipe(
    Match.withReturnType<Option.Option<RegateEntity>>(),
    Match.when("conversation", () =>
      Option.map(
        Option.all({
          postId: Option.fromNullable(row.postId),
          teamId: Option.fromNullable(row.post?.teamId),
        }),
        RegateEntity.Conversation,
      ),
    ),
    Match.when("decision", () =>
      Option.map(Option.fromNullable(row.decision), ({ id, postId, post }) =>
        RegateEntity.Decision({ decisionId: id, postId, teamId: post.teamId }),
      ),
    ),
    Match.when("call", () =>
      Option.map(
        Option.all({
          callId: Option.fromNullable(row.callId),
          teamId: Option.fromNullable(row.call?.teamId),
        }),
        RegateEntity.Call,
      ),
    ),
    Match.when("agentChat", () =>
      Option.map(Option.fromNullable(row.agentConversationId), (agentConversationId) =>
        RegateEntity.AgentChat({ agentConversationId }),
      ),
    ),
    Match.orElse(() => Option.none<RegateEntity>()),
  );

const regateSourcesOf = (rows: ReadonlyArray<RegateSourceRow>) =>
  Array.filterMap(rows, (row) =>
    Option.map(
      entityOf(row),
      (entity): RegateSource => ({
        id: row.id,
        storyId: row.storyId,
        organizationId: row.organizationId,
        sourceKey: row.sourceKey,
        entity,
        held: pipe(storyRowGate(row.gateKey), Option.getOrNull),
      }),
    ),
  );

export const scopeOfEntity = (entity: RegateEntity) =>
  RegateEntity.$match(entity, {
    Conversation: ({ teamId }): RegateScope => ({ _tag: "circle", teamId }),
    Decision: ({ teamId }): RegateScope => ({ _tag: "circle", teamId }),
    Call: ({ teamId }): RegateScope => ({ _tag: "circle", teamId }),
    AgentChat: ({ agentConversationId }): RegateScope => ({
      _tag: "agentChat",
      agentConversationId,
    }),
  });

const scopeWhere = (scope: RegateScope) =>
  Match.valueTags(scope, {
    circle: ({ teamId }) =>
      ({
        OR: [
          { kind: "conversation", post: { is: { teamId } } },
          { kind: "decision", decision: { is: { post: { teamId } } } },
          { kind: "call", call: { is: { teamId } } },
          {
            kind: "agentChat",
            agentConversation: { is: { sharedWithCircles: { some: { teamId } } } },
          },
          { kind: "agentChat", gateTeamId: teamId },
        ],
      }) satisfies Prisma.StorySourceWhereInput,
    agentChat: ({ agentConversationId }) =>
      ({ kind: "agentChat", agentConversationId }) satisfies Prisma.StorySourceWhereInput,
    story: ({ storyId }) => ({ storyId }) satisfies Prisma.StorySourceWhereInput,
  });

export const sourcesOfScope = Effect.fn("stories.regate.sourcesOfScope")(function* ({
  organizationId,
  scope,
}: SourcesOfScopeOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.storySource.findMany({
    where: {
      AND: [
        { organizationId, kind: { in: [...STORY_REGATE_SOURCE_KINDS] }, state: { not: "gone" } },
        scopeWhere(scope),
      ],
    },
    select: REGATE_SOURCE_SELECT,
  });

  return regateSourcesOf(rows);
});

export const sourcesPage = Effect.fn("stories.regate.sourcesPage")(function* (
  after: Option.Option<string>,
  size: number,
) {
  const db = yield* PrismaService;

  const rows = yield* db.storySource.findMany({
    where: {
      kind: { in: [...STORY_REGATE_SOURCE_KINDS] },
      state: { not: "gone" },
      ...Option.match(after, { onNone: () => ({}), onSome: (id) => ({ id: { gt: id } }) }),
    },
    orderBy: { id: "asc" },
    take: size,
    select: REGATE_SOURCE_SELECT,
  });

  return {
    sources: regateSourcesOf(rows),
    last: Option.map(Array.last(rows), ({ id }) => id),
    full: rows.length === size,
  };
});
