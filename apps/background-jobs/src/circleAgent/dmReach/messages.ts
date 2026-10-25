import type { Prisma } from "@reintersect/database";
import type { DmConversationRead, DmReachTurnFacts } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { dev } from "@reintersect/effect";
import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect, Option, Order, Record } from "effect";
import {
  AGENT_MESSAGE_BUDGETS,
  AGENT_MESSAGE_DIRECT_SELECT,
  directMessageInput,
  loadAgentMessages,
} from "#ai/agentMessages/index";
import { personLabel } from "#ai/execute/text";
import { Audience, pairMessageWhere } from "#ai/tools/audience";
import { SECTION_SEPARATOR } from "#circleAgent/promptMaterial";
import { PUBLISHED_DM } from "#lib/publishedMessages";
import {
  directMessagePair,
  directMessagePartner,
} from "#services/reintersectSearch/directMessageResults";
import { buildSearchQueries } from "#services/reintersectSearch/queries";
import { decodeIndexedSearchHits } from "#services/reintersectSearch/results";

const DM_READ_KINDS = ["message", "agent", "call", "system", "moveLink"] as const;

const RENDER_CONCURRENCY = 4;

const DM_READ_SELECT = {
  ...AGENT_MESSAGE_DIRECT_SELECT,
  fromMemberId: true,
  toMemberId: true,
  toMember: { select: { user: { select: { firstName: true, lastName: true } } } },
} satisfies Prisma.MemberChatMessageSelect;

type DmReadRow = Prisma.MemberChatMessageGetPayload<{ select: typeof DM_READ_SELECT }>;

export interface AskerConversations {
  readonly askerMemberId: string;
  readonly organizationId: string;
  readonly withMemberId: Option.Option<string>;
}

const askerMessagesWhere = ({ askerMemberId, organizationId, withMemberId }: AskerConversations) =>
  ({
    ...PUBLISHED_DM,
    kind: { in: [...DM_READ_KINDS] },
    fromMember: { organizationId },
    ...Option.match(withMemberId, {
      onNone: () => ({ OR: [{ fromMemberId: askerMemberId }, { toMemberId: askerMemberId }] }),
      onSome: (memberId) => pairMessageWhere({ memberIds: [askerMemberId, memberId] }),
    }),
  }) satisfies Prisma.MemberChatMessageWhereInput;

interface FindAskerMessageOptions {
  readonly scope: AskerConversations;
  readonly messageId: string;
}

export const findAskerMessage = Effect.fn("circleAgent.dmReach.findMessage")(function* ({
  scope,
  messageId,
}: FindAskerMessageOptions) {
  const db = yield* PrismaService;

  const message = yield* db.memberChatMessage.findFirst({
    where: { AND: [{ id: messageId }, askerMessagesWhere(scope)] },
    select: { id: true, createdAt: true, fromMemberId: true, toMemberId: true },
  });

  return Option.fromNullable(message);
});

interface LoadAskerPageOptions {
  readonly scope: AskerConversations;
  readonly before: Option.Option<{ readonly id: string; readonly createdAt: Date }>;
  readonly limit: number;
}

export const loadAskerPage = Effect.fn("circleAgent.dmReach.loadPage")(function* ({
  scope,
  before,
  limit,
}: LoadAskerPageOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.memberChatMessage.findMany({
    where: {
      AND: [
        askerMessagesWhere(scope),
        ...Option.toArray(
          Option.map(before, ({ id, createdAt }) => ({
            OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }],
          })),
        ),
      ],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    select: DM_READ_SELECT,
  });

  return { rows: Array.reverse(Array.take(rows, limit)), more: rows.length > limit };
});

interface SearchAskerMessagesOptions {
  readonly scope: AskerConversations;
  readonly query: string;
  readonly limit: number;
}

export const searchAskerMessages = Effect.fn("circleAgent.dmReach.search")(function* ({
  scope,
  query,
  limit,
}: SearchAskerMessagesOptions) {
  const db = yield* PrismaService;
  const meilisearch = yield* MeilisearchService;

  const queries = buildSearchQueries({
    circleIds: [],
    directMessageParticipants: [scope.askerMemberId, ...Option.toArray(scope.withMemberId)],
    keywordOnly: dev,
    kinds: ["directMessage"],
    memberId: scope.askerMemberId,
    orgId: scope.organizationId,
    query,
  });
  const response = yield* meilisearch.federatedSearch<Record<string, unknown>>({
    federation: { limit, offset: 0 },
    queries,
  });
  const hits = yield* decodeIndexedSearchHits(response.hits);
  const ids = Array.map(hits, ({ id }) => id);

  if (!Array.isNonEmptyReadonlyArray(ids)) return Array.empty<DmReadRow>();

  return yield* db.memberChatMessage.findMany({
    where: { AND: [{ id: { in: ids } }, askerMessagesWhere(scope)] },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: DM_READ_SELECT,
  });
});

interface RenderConversationOptions {
  readonly rows: Array.NonEmptyReadonlyArray<DmReadRow>;
  readonly facts: DmReachTurnFacts;
  readonly more: boolean;
}

const renderConversation = Effect.fn("circleAgent.dmReach.renderConversation")(function* ({
  rows,
  facts,
  more,
}: RenderConversationOptions) {
  const askerMemberId = facts.asker.memberId;
  const oldest = Array.headNonEmpty(rows);
  const newest = Array.lastNonEmpty(rows);
  const withMemberId = directMessagePartner(askerMemberId, oldest);

  const messages = yield* loadAgentMessages({
    rows: Array.map(rows, directMessageInput),
    audience: Audience.Pair({
      memberIds: [askerMemberId, withMemberId],
      allowedCircleIds: facts.audience.allowedCircleIds,
      sourceMessageId: newest.id,
    }),
    viewer: Option.some(facts.asker),
    budget: AGENT_MESSAGE_BUDGETS.direct,
  });

  return {
    pair: directMessagePair(oldest),
    withMemberId,
    withName: personLabel(
      oldest.fromMemberId === withMemberId ? oldest.fromMember.user : oldest.toMember.user,
    ),
    text: Array.join(
      Array.map(messages, ({ text }) => text),
      SECTION_SEPARATOR,
    ),
    latestMessageId: newest.id,
    newestAt: newest.createdAt,
    earlierMessageId: Option.filter(Option.some(oldest.id), () => more),
  } satisfies DmConversationRead;
});

interface RenderConversationsOptions {
  readonly rows: ReadonlyArray<DmReadRow>;
  readonly facts: DmReachTurnFacts;
  readonly more: boolean;
}

const newestFirst = Order.reverse(
  Order.mapInput(Order.Date, ({ newestAt }: DmConversationRead) => newestAt),
);

export const renderConversations = Effect.fn("circleAgent.dmReach.renderConversations")(function* ({
  rows,
  facts,
  more,
}: RenderConversationsOptions) {
  const groups = Array.groupBy(rows, (row) => Array.join(directMessagePair(row), ":"));
  const conversations = yield* Effect.forEach(
    Record.values(groups),
    (group) => renderConversation({ rows: group, facts, more }),
    { concurrency: RENDER_CONCURRENCY },
  );

  return Array.sort(conversations, newestFirst);
});
