import type { AgentMessageHit } from "@reintersect/effect/services";
import type { ConversationTarget, SearchAnswerDecision } from "#searchAnswer/citations";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { searchAgentMessages, searchCalls } from "@reintersect/effect/services";
import { dev } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { searchAnswerSources } from "#searchAnswer/citations";
import { searchLinks } from "#searchAnswer/links";

const MEMORY_LIMIT = 8;
const MEMORY_HOPS = 1;
const CONVERSATION_LIMIT = 6;
const CALL_LIMIT = 4;
const PEOPLE_LIMIT = 3;
const LINK_LIMIT = 4;

interface MemberScopesOptions {
  readonly circleIds: ReadonlyArray<string>;
  readonly memberId: string;
  readonly orgId: string;
}

export const memberScopes = ({ circleIds, memberId, orgId }: MemberScopesOptions) => [
  { kind: "member" as const, organizationId: orgId, memberId },
  ...circleIds.map((teamId) => ({ kind: "circle" as const, organizationId: orgId, teamId })),
  { kind: "workspace" as const, organizationId: orgId },
];

export const memberCircleIds = Effect.fn("search.circleIds")(function* (memberId: string) {
  const db = yield* PrismaService;

  const circles = yield* db.teamMember.findMany({
    where: { memberId, disabled: false },
    select: { teamId: true },
  });

  return circles.map(({ teamId }) => teamId);
});

interface MemoryDecisionsOptions {
  readonly circleIds: ReadonlyArray<string>;
  readonly memoryIds: ReadonlyArray<string>;
}

export const memoryDecisions = Effect.fn("search.memoryDecisions")(function* ({
  circleIds,
  memoryIds,
}: MemoryDecisionsOptions) {
  const db = yield* PrismaService;

  if (memoryIds.length === 0) return HashMap.empty<string, SearchAnswerDecision>();

  const rows = yield* db.agentMemoryProvenance.findMany({
    where: {
      memoryId: { in: [...memoryIds] },
      decisionId: { not: null },
      post: { teamId: { in: [...circleIds] } },
    },
    select: {
      memoryId: true,
      decisionId: true,
      postId: true,
      decision: { select: { titleText: true } },
      post: { select: { team: { select: { slug: true } } } },
    },
  });

  return HashMap.fromIterable(
    Array.filterMap(rows, (row) =>
      pipe(
        Option.all({
          decision: Option.fromNullable(row.decision),
          decisionId: Option.fromNullable(row.decisionId),
          post: Option.fromNullable(row.post),
          postId: Option.fromNullable(row.postId),
        }),
        Option.map(
          ({ decision, decisionId, post, postId }) =>
            [
              row.memoryId,
              {
                decisionId,
                postId,
                teamSlug: post.team.slug,
                title: decision.titleText,
              } satisfies SearchAnswerDecision,
            ] as const,
        ),
      ),
    ),
  );
});

const postTargets = Effect.fn("search.answer.postTargets")(function* (
  conversations: ReadonlyArray<AgentMessageHit>,
) {
  const db = yield* PrismaService;

  const postIds = pipe(
    conversations,
    Array.filterMap(({ conversationId, kind }) =>
      kind === "post" ? Option.some(conversationId) : Option.none(),
    ),
    Array.dedupe,
  );

  if (postIds.length === 0) return HashMap.empty<string, ConversationTarget>();

  const posts = yield* db.teamMessageBoardPost.findMany({
    where: { id: { in: postIds } },
    select: { id: true, team: { select: { slug: true } } },
  });

  return HashMap.fromIterable(
    posts.map(({ id, team }) => [id, { postId: id, teamSlug: team.slug }] as const),
  );
});

export interface SearchAnswerRetrievalOptions {
  readonly memberId: string;
  readonly orgId: string;
  readonly query: string;
  readonly userId: string;
}

export const searchAnswerRetrieval = Effect.fn("search.answer.retrieval")(function* ({
  memberId,
  orgId,
  query,
  userId,
}: SearchAnswerRetrievalOptions) {
  const agentMemory = yield* AgentMemory;

  const circleIds = yield* memberCircleIds(memberId);
  const scopes = memberScopes({ circleIds, memberId, orgId });
  const subject = { memberId, orgId, userId };

  const access = { circleIds, memberId, orgId };
  const [{ memories, decisions }, { conversations, targets }, calls, people, links] =
    yield* Effect.all(
      [
        agentMemory
          .retrieve({
            entityIndex: false,
            hops: MEMORY_HOPS,
            limit: MEMORY_LIMIT,
            query,
            scopes,
            subject,
          })
          .pipe(
            Effect.bindTo("memories"),
            Effect.bind("decisions", ({ memories: found }) =>
              memoryDecisions({ circleIds, memoryIds: Array.map(found, ({ id }) => id) }),
            ),
          ),
        searchAgentMessages({ access, keywordOnly: dev, limit: CONVERSATION_LIMIT, query }).pipe(
          Effect.bindTo("conversations"),
          Effect.bind("targets", ({ conversations: hits }) => postTargets(hits)),
        ),
        searchCalls({ access: { circleIds, orgId }, keywordOnly: dev, limit: CALL_LIMIT, query }),
        agentMemory.entities.findPeople({ limit: PEOPLE_LIMIT, scopes, subject, topic: query }),
        searchLinks({ access, keywordOnly: dev, limit: LINK_LIMIT, query }),
      ],
      { concurrency: 5 },
    );

  return searchAnswerSources({
    calls,
    conversations,
    decisions,
    links,
    memories,
    people,
    targets,
  });
});
