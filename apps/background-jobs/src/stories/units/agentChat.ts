import type { StoryUnitPageOptions, StoryUnitSourceOptions } from "./types.ts";
import { type Prisma, PrismaService } from "@reintersect/database";
import {
  assistantTextInclude,
  assistantTextParts,
} from "@reintersect/database/agentTranscript/prisma";
import { agentChatStoryGate } from "@reintersect/effect/schema";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashMap, Option } from "effect";
import { loadAgentChatGates } from "#stories/access/gateOf";
import { feedCursor, storyUnitOf, storyUnitPageOf } from "./draft.ts";
import { agentChatEligibility } from "./eligibility.ts";
import { loadUnitEntityKeys, loadUnitResourceKeys, unitKeysOf } from "./featureKeys.ts";
import { agentChatUnitText } from "./text.ts";
import { agentChatUnitKey } from "./types.ts";

const AGENT_CHAT_UNIT_SELECT = {
  id: true,
  memberId: true,
  title: true,
  purpose: true,
  deletedAt: true,
  createdAt: true,
  lastMessageAt: true,
  participants: { select: { memberId: true } },
  summaries: {
    where: { deletedAt: null },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 1,
    select: { summary: true },
  },
  userMessages: {
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: 1,
    select: { content: true, createdAt: true },
  },
  assistantMessages: {
    where: { completedAt: { not: null } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 1,
    select: { ...assistantTextInclude, createdAt: true },
  },
} satisfies Prisma.MemberAgentConversationSelect;

type AgentChatUnitRow = Prisma.MemberAgentConversationGetPayload<{
  select: typeof AGENT_CHAT_UNIT_SELECT;
}>;

export const agentChatUnits = Effect.fn("stories.units.agentChats")(function* ({
  organizationId,
  ids,
}: StoryUnitSourceOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return [];

  const conversationIds = Array.dedupe(ids);
  const rows = yield* db.memberAgentConversation.findMany({
    where: { id: { in: conversationIds }, organizationId, parentId: null },
    select: AGENT_CHAT_UNIT_SELECT,
  });
  const entityKeys = yield* loadUnitEntityKeys({
    organizationId,
    where: { conversationId: { in: conversationIds } },
    sourceOf: (row) => Option.fromNullable(row.conversationId),
  });
  const resourceKeys = yield* loadUnitResourceKeys({
    where: { organizationId, agentConversationId: { in: conversationIds } },
    sourceOf: (row) => Option.fromNullable(row.agentConversationId),
  });
  const gates = yield* loadAgentChatGates({ organizationId, ids: conversationIds });

  const gateOf = ({ id, deletedAt }: AgentChatUnitRow) =>
    deletedAt === null ? HashMap.get(gates, id) : Option.some(Option.some(agentChatStoryGate(id)));

  return Array.filterMap(rows, (row) =>
    Option.map(gateOf(row), (gate) =>
      storyUnitOf({
        organizationId,
        kind: "agentChat",
        sourceKey: agentChatUnitKey(row.id),
        sourceId: row.id,
        gate,
        eligibility: agentChatEligibility({
          deleted: row.deletedAt !== null,
          purpose: row.purpose,
          answered: Option.exists(
            Option.all({
              prompt: Array.head(row.userMessages),
              answer: Array.head(row.assistantMessages),
            }),
            ({ prompt, answer }) => answer.createdAt.getTime() >= prompt.createdAt.getTime(),
          ),
        }),
        text: agentChatUnitText({
          title: Option.fromNullable(row.title),
          summary: Option.map(Array.head(row.summaries), ({ summary }) => summary),
          firstUserMessage: Option.map(Array.head(row.userMessages), ({ content }) =>
            plainTextFromContent(content),
          ),
          finalAnswer: Option.map(Array.head(row.assistantMessages), (message) =>
            Array.join(
              Array.map(assistantTextParts(message), ({ text }) => text),
              " ",
            ),
          ),
        }),
        startedAt: row.createdAt,
        lastActivityAt: row.lastMessageAt,
        participantIds: Array.prepend(
          Array.map(row.participants, ({ memberId }) => memberId),
          row.memberId,
        ),
        entityKeys: unitKeysOf(entityKeys, row.id),
        resourceKeys: unitKeysOf(resourceKeys, row.id),
      }),
    ),
  );
});

export const agentChatUnitPage = Effect.fn("stories.units.agentChatPage")(function* ({
  organizationId,
  after,
  limit,
}: StoryUnitPageOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.memberAgentConversation.findMany({
    where: {
      organizationId,
      parentId: null,
      ...Option.match(after, {
        onNone: () => ({}),
        onSome: ({ at, id }) => ({
          OR: [
            { lastMessageAt: { gt: new Date(at) } },
            { lastMessageAt: new Date(at), id: { gt: id } },
          ],
        }),
      }),
    },
    orderBy: [{ lastMessageAt: "asc" }, { id: "asc" }],
    take: limit,
    select: { id: true, lastMessageAt: true },
  });
  const units = yield* agentChatUnits({ organizationId, ids: Array.map(rows, ({ id }) => id) });

  return storyUnitPageOf({
    after,
    limit,
    rows,
    units,
    cursorOf: ({ id, lastMessageAt }) => feedCursor(lastMessageAt, id),
  });
});
