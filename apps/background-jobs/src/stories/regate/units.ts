import type { UnitGate } from "#stories/access/types";
import type { RegateScope } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { agentChatStoryGate } from "@reintersect/effect/schema";
import { Array, Effect, HashMap, Match, Option } from "effect";
import {
  gateOfConversation,
  loadAgentChatGates,
  loadUngatedCircleIds,
} from "#stories/access/gateOf";
import { agentChatUnitKey, storyUnitGateColumns } from "#stories/units/types";
import { mapInRefChunks } from "./chunks.ts";

interface ChatUnitGate {
  readonly agentConversationId: string;
  readonly gate: UnitGate;
}

interface MoveChatUnitsOptions {
  readonly organizationId: string;
  readonly chats: ReadonlyArray<ChatUnitGate>;
}

const moveChatUnits = Effect.fn("stories.regate.units.moveChats")(function* ({
  organizationId,
  chats,
}: MoveChatUnitsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(chats)) return 0;

  const moved = Array.map(chats, ({ agentConversationId, gate }) => ({
    sourceKey: agentChatUnitKey(agentConversationId),
    ...storyUnitGateColumns(gate),
  }));

  return yield* db.$executeRaw(Prisma.sql`
    UPDATE "StoryUnit" AS unit
    SET "gateKey" = moved."gateKey",
      "roomKey" = moved."roomKey",
      "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${JSON.stringify(moved)}::jsonb)
      AS moved("sourceKey" text, "gateKey" text, "roomKey" text)
    WHERE unit."organizationId" = ${organizationId}
      AND unit."kind" = 'agentChat'
      AND unit."sourceKey" = moved."sourceKey"
      AND (unit."gateKey", unit."roomKey") IS DISTINCT FROM (moved."gateKey", moved."roomKey")
  `);
});

interface CircleUnitsOptions {
  readonly organizationId: string;
  readonly teamId: string;
}

const regateCircleUnits = Effect.fn("stories.regate.units.circle")(function* ({
  organizationId,
  teamId,
}: CircleUnitsOptions) {
  const db = yield* PrismaService;

  const ungated = yield* loadUngatedCircleIds({ organizationId, teamIds: [teamId] });
  const { gateKey, roomKey } = storyUnitGateColumns(gateOfConversation({ teamId }, ungated));

  const conversations = yield* db.$executeRaw(Prisma.sql`
    UPDATE "StoryUnit" AS unit
    SET "gateKey" = ${gateKey}, "roomKey" = ${roomKey}, "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM "TeamMessageBoardPost" AS post
    WHERE unit."organizationId" = ${organizationId}
      AND unit."kind" = 'conversation'
      AND post."id" = unit."sourceId"
      AND post."teamId" = ${teamId}
      AND (unit."gateKey", unit."roomKey") IS DISTINCT FROM (${gateKey}, ${roomKey})
  `);
  const calls = yield* db.$executeRaw(Prisma.sql`
    UPDATE "StoryUnit" AS unit
    SET "gateKey" = ${gateKey}, "roomKey" = ${roomKey}, "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM "Call" AS call
    WHERE unit."organizationId" = ${organizationId}
      AND unit."kind" = 'call'
      AND call."id" = unit."sourceId"
      AND call."teamId" = ${teamId}
      AND (unit."gateKey", unit."roomKey") IS DISTINCT FROM (${gateKey}, ${roomKey})
  `);

  const shared = yield* db.memberAgentConversation.findMany({
    where: {
      organizationId,
      deletedAt: null,
      parentId: null,
      sharedWithCircles: { some: { teamId } },
    },
    select: { id: true },
  });
  const gates = yield* mapInRefChunks(
    Array.map(shared, ({ id }) => id),
    (ids) => loadAgentChatGates({ organizationId, ids }),
  );
  const chats = yield* moveChatUnits({
    organizationId,
    chats: Array.filterMap(shared, ({ id }) =>
      Option.map(HashMap.get(gates, id), (gate) => ({ agentConversationId: id, gate })),
    ),
  });

  yield* Effect.annotateCurrentSpan({
    "stories.regate.units_conversations": conversations,
    "stories.regate.units_calls": calls,
    "stories.regate.units_chats": chats,
  });

  return conversations + calls + chats;
});

interface ChatUnitsOptions {
  readonly organizationId: string;
  readonly agentConversationId: string;
}

const regateChatUnits = Effect.fn("stories.regate.units.agentChat")(function* ({
  organizationId,
  agentConversationId,
}: ChatUnitsOptions) {
  const db = yield* PrismaService;

  const chat = yield* db.memberAgentConversation.findFirst({
    where: { id: agentConversationId, organizationId, parentId: null },
    select: { id: true, deletedAt: true },
  });
  const gates = yield* loadAgentChatGates({ organizationId, ids: [agentConversationId] });

  const gate = Option.flatMap(Option.fromNullable(chat), ({ id, deletedAt }) =>
    deletedAt === null ? HashMap.get(gates, id) : Option.some(Option.some(agentChatStoryGate(id))),
  );
  const chats = yield* moveChatUnits({
    organizationId,
    chats: Option.toArray(
      Option.map(gate, (unitGate) => ({ agentConversationId, gate: unitGate })),
    ),
  });

  yield* Effect.annotateCurrentSpan("stories.regate.units_chats", chats);

  return chats;
});

export interface RegateScopeUnitsOptions {
  readonly organizationId: string;
  readonly scope: RegateScope;
}

export const regateScopeUnits = Effect.fn("stories.regate.units")(
  ({ organizationId, scope }: RegateScopeUnitsOptions) =>
    Match.valueTags(scope, {
      circle: ({ teamId }) => regateCircleUnits({ organizationId, teamId }),
      agentChat: ({ agentConversationId }) =>
        regateChatUnits({ organizationId, agentConversationId }),
      story: () => Effect.succeed(0),
    }),
);
