import type { HomeBriefSources } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { ULID_LENGTH, withUlidTimestamp } from "@reintersect/database/ulid";
import { HOME_BRIEF_PARTICIPANTS_MAX, homeBriefMessageSourcesOf } from "@reintersect/effect/schema";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

export const BRIEF_SOURCE_MESSAGES_SCAN = 2000;

export const BRIEF_SOURCE_EVENTS_SCAN = 800;

export const BRIEF_LAST_EXCHANGE_EVENTS = 2;

export type BriefSources = Omit<HomeBriefSources, "agentKind">;

type SourceEntry = readonly [string, BriefSources];

const grouped = <Row>(rows: ReadonlyArray<Row>, keyOf: (row: Row) => string | null) =>
  pipe(
    Array.filterMap(rows, (row) =>
      Option.map(Option.fromNullable(keyOf(row)), (key) => [key, row] as const),
    ),
    Array.groupBy(([key]) => key),
  );

const rowsFor = <Row>(groups: Record<string, ReadonlyArray<readonly [string, Row]>>, key: string) =>
  Array.map(groups[key] ?? [], ([, row]) => row);

export interface BriefSourceWindow {
  readonly startedAt: Date;
  readonly endedAt: Date;
}

export interface ConversationSourceRequest {
  readonly postId: string;
  readonly leadMemberId: string | null;
  readonly evidenceMessageIds: ReadonlyArray<string>;
}

interface ConversationSourcesOptions extends BriefSourceWindow {
  readonly requests: ReadonlyArray<ConversationSourceRequest>;
}

const MESSAGE_SELECT = {
  id: true,
  postId: true,
  author: { select: { memberId: true } },
} as const;

const NEWEST_MESSAGES_FIRST = [{ createdAt: "desc" }, { id: "desc" }] as const;

export const loadConversationSources = Effect.fn("home.brief.conversationSources")(function* ({
  requests,
  startedAt,
  endedAt,
}: ConversationSourcesOptions) {
  const db = yield* PrismaService;

  const postIds = Array.map(requests, ({ postId }) => postId);
  if (Array.isEmptyReadonlyArray(postIds)) return HashMap.empty<string, BriefSources>();

  const inWindow = {
    ...PUBLISHED_COMMENT,
    postId: { in: postIds },
    internal: false,
    createdAt: { gte: startedAt, lte: endedAt },
  };
  const totals = yield* db.teamMessageBoardPostComment.groupBy({
    by: ["postId"],
    where: inWindow,
    _count: { _all: true },
  });
  const recent = yield* db.teamMessageBoardPostComment.findMany({
    where: inWindow,
    orderBy: [...NEWEST_MESSAGES_FIRST],
    take: BRIEF_SOURCE_MESSAGES_SCAN,
    select: MESSAGE_SELECT,
  });
  const active = HashSet.fromIterable(
    Array.filterMap(totals, ({ postId }) => Option.fromNullable(postId)),
  );
  const quiet = Array.filter(requests, ({ postId }) => !HashSet.has(active, postId));
  const evidenceIds = Array.flatMap(quiet, ({ evidenceMessageIds }) => evidenceMessageIds);
  const evidence = Array.isEmptyReadonlyArray(evidenceIds)
    ? []
    : yield* db.teamMessageBoardPostComment.findMany({
        where: {
          ...PUBLISHED_COMMENT,
          id: { in: evidenceIds },
          postId: { in: Array.map(quiet, ({ postId }) => postId) },
          internal: false,
        },
        orderBy: [...NEWEST_MESSAGES_FIRST],
        select: MESSAGE_SELECT,
      });
  const totalByPost = HashMap.fromIterable(
    Array.filterMap(totals, ({ postId, _count }) =>
      Option.map(Option.fromNullable(postId), (id) => [id, _count._all] as const),
    ),
  );
  const recentByPost = grouped(recent, ({ postId }) => postId);
  const evidenceByPost = grouped(evidence, ({ postId }) => postId);

  return HashMap.fromIterable(
    Array.map(requests, ({ postId, leadMemberId, evidenceMessageIds }): SourceEntry => {
      const lead = Option.toArray(Option.fromNullable(leadMemberId));
      const cited = Array.filter(rowsFor(evidenceByPost, postId), ({ id }) =>
        Array.contains(evidenceMessageIds, id),
      );
      const sources = Option.match(HashMap.get(totalByPost, postId), {
        onNone: () => ({ newestFirst: cited, total: cited.length }),
        onSome: (total) => ({ newestFirst: rowsFor(recentByPost, postId), total }),
      });

      return [
        postId,
        homeBriefMessageSourcesOf({
          lead,
          total: sources.total,
          newestFirst: Array.map(sources.newestFirst, ({ id, author }) => ({
            id,
            memberId: author.memberId,
          })),
        }),
      ];
    }),
  );
});

export interface AgentChatSourceRequest {
  readonly conversationId: string;
  readonly ownerMemberId: string;
}

interface AgentChatSourcesOptions extends BriefSourceWindow {
  readonly requests: ReadonlyArray<AgentChatSourceRequest>;
}

const ulidFloor = (at: Date) => withUlidTimestamp("0".repeat(ULID_LENGTH), at.getTime());

const ulidCeiling = (at: Date) => withUlidTimestamp("Z".repeat(ULID_LENGTH), at.getTime());

const EVENT_SELECT = {
  id: true,
  conversationId: true,
  userMessage: { select: { authorId: true } },
} as const;

export const loadAgentChatSources = Effect.fn("home.brief.agentChatSources")(function* ({
  requests,
  startedAt,
  endedAt,
}: AgentChatSourcesOptions) {
  const db = yield* PrismaService;

  const conversationIds = Array.map(requests, ({ conversationId }) => conversationId);
  if (Array.isEmptyReadonlyArray(conversationIds)) return HashMap.empty<string, BriefSources>();

  const messages = {
    parentId: null,
    OR: [{ userMessageId: { not: null } }, { assistantMessageId: { not: null } }],
  };
  const inWindow = {
    ...messages,
    conversationId: { in: conversationIds },
    id: { gte: ulidFloor(startedAt), lte: ulidCeiling(endedAt) },
  };
  const totals = yield* db.memberAgentConversationEvent.groupBy({
    by: ["conversationId"],
    where: inWindow,
    _count: { _all: true },
  });
  const recent = yield* db.memberAgentConversationEvent.findMany({
    where: inWindow,
    orderBy: { id: "desc" },
    take: BRIEF_SOURCE_EVENTS_SCAN,
    select: EVENT_SELECT,
  });
  const active = HashSet.fromIterable(Array.map(totals, ({ conversationId }) => conversationId));
  const quietIds = Array.filter(conversationIds, (id) => !HashSet.has(active, id));
  const latest = Array.isEmptyReadonlyArray(quietIds)
    ? []
    : yield* db.memberAgentConversationEvent.findMany({
        where: {
          ...messages,
          conversationId: { in: quietIds },
          id: { lte: ulidCeiling(endedAt) },
        },
        orderBy: { id: "desc" },
        take: BRIEF_SOURCE_EVENTS_SCAN,
        select: EVENT_SELECT,
      });
  const totalByChat = HashMap.fromIterable(
    Array.map(totals, ({ conversationId, _count }) => [conversationId, _count._all] as const),
  );
  const recentByChat = grouped(recent, ({ conversationId }) => conversationId);
  const latestByChat = grouped(latest, ({ conversationId }) => conversationId);

  return HashMap.fromIterable(
    Array.map(requests, ({ conversationId, ownerMemberId }): SourceEntry => {
      const lastExchange = Array.take(
        rowsFor(latestByChat, conversationId),
        BRIEF_LAST_EXCHANGE_EVENTS,
      );
      const sources = Option.match(HashMap.get(totalByChat, conversationId), {
        onNone: () => ({ newestFirst: lastExchange, total: lastExchange.length }),
        onSome: (total) => ({ newestFirst: rowsFor(recentByChat, conversationId), total }),
      });
      const written = homeBriefMessageSourcesOf({
        lead: [],
        total: sources.total,
        newestFirst: Array.map(sources.newestFirst, ({ id, userMessage }) => ({
          id,
          memberId: userMessage?.authorId ?? null,
        })),
      });

      return [
        conversationId,
        Array.isEmptyReadonlyArray(written.participantIds)
          ? { ...written, participantIds: [ownerMemberId] }
          : written,
      ];
    }),
  );
});

export const loadCallParticipants = Effect.fn("home.brief.callParticipants")(function* (
  callIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(callIds)) return HashMap.empty<string, Array<string>>();

  const joined = yield* db.callParticipant.findMany({
    where: { callId: { in: [...callIds] }, memberId: { not: null }, firstJoinedAt: { not: null } },
    orderBy: { lastJoinedAt: "desc" },
    select: { callId: true, memberId: true },
  });
  const byCall = grouped(joined, ({ callId }) => callId);

  return HashMap.fromIterable(
    Array.map(
      callIds,
      (callId) =>
        [
          callId,
          pipe(
            Array.filterMap(rowsFor(byCall, callId), ({ memberId }) =>
              Option.fromNullable(memberId),
            ),
            Array.dedupe,
            Array.take(HOME_BRIEF_PARTICIPANTS_MAX),
          ),
        ] as const,
    ),
  );
});
