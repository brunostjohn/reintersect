import { PrismaPg } from "@prisma/adapter-pg";
import { BRUNO_MEMBER_ID, PrismaClient } from "@reintersect/database";
import { promptDocument, promptParagraph } from "@reintersect/database/agentFixtures";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import {
  insertTranscriptRows,
  transcriptMessageData,
} from "@reintersect/database/agentTranscript/prisma";
import { ensureConversationStateSql } from "@reintersect/database/turnState";
import { deterministicUlid } from "@reintersect/database/ulid";
import { codingTurn } from "./codingTurnParts";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

const CONVERSATION_ID = "loadtestagentcodingturns";
const ID_PREFIX = "ltcoding";
const LOADTEST_TITLE = "Loadtest: coding turns";
const TURN_COUNT = 3;
const BASE_MS = Date.UTC(2026, 0, 3, 9);
const TURN_SPACING_MS = 20 * 60 * 1000;

const PROMPTS = [
  "Expanding a chain in a long agent turn makes the history jump. Trace why and fix it without changing how collapsed chains look.",
  "Now cover it with tests: a diff expanding above the viewport, one expanding below it, and a chain that splits into two segments.",
  "Run the dashboard and virtual list checks, fix anything that fails, and summarise what changed.",
];

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const userMessageId = (turn: number) => `${ID_PREFIX}u${turn}`;

const assistantMessageId = (turn: number) => `${ID_PREFIX}a${turn}`;

const removeExisting = async () => {
  const removed = await db.memberAgentConversationEvent.deleteMany({
    where: { userMessageId: { startsWith: ID_PREFIX } },
  });
  await db.memberAgentConversationEvent.deleteMany({
    where: { assistantMessageId: { startsWith: ID_PREFIX } },
  });
  await db.memberAgentConversationUserMessage.deleteMany({
    where: { id: { startsWith: ID_PREFIX } },
  });
  await db.memberAgentConversationAssistantMessage.deleteMany({
    where: { id: { startsWith: ID_PREFIX } },
  });

  return removed.count;
};

const main = async () => {
  const removed = await removeExisting();

  if (process.env.LOADTEST_CLEAN === "1") {
    await db.memberAgentConversation.deleteMany({ where: { id: CONVERSATION_ID } });
    console.log(`Removed ${removed} load-test coding turns and the conversation.`);
    return;
  }

  const member = await db.member.findUnique({
    where: { id: BRUNO_MEMBER_ID },
    select: { id: true, organizationId: true },
  });
  if (member === null) {
    throw new Error("Seeded Bruno member not found, run the normal seed first.");
  }

  const turns = Array.from({ length: TURN_COUNT }, (_unused, turn) => {
    const coding = codingTurn({
      turn,
      askedAt: BASE_MS + turn * TURN_SPACING_MS,
      messageId: assistantMessageId(turn),
    });
    const assistantEventId = deterministicUlid(coding.repliedAt, assistantMessageId(turn));

    return {
      turn,
      ...coding,
      assistantEventId,
      rows: transcriptRows({
        conversationId: CONVERSATION_ID,
        parentEvent: { id: assistantEventId, sortPath: assistantEventId },
        message: coding.message,
        settled: true,
      }),
    };
  });
  const lastRespondedAt = new Date(turns[TURN_COUNT - 1].finishedAt);

  await db.memberAgentConversation.upsert({
    where: { id: CONVERSATION_ID },
    create: {
      id: CONVERSATION_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: member.organizationId,
      title: LOADTEST_TITLE,
      conversationType: "reintersect",
      modelProvider: "AnthropicClaudeCode",
      modelId: "claude-opus-4-5",
      reasoningEffort: "high",
      contextWindow: 200_000,
      createdAt: new Date(BASE_MS),
      updatedAt: new Date(BASE_MS),
    },
    update: { title: LOADTEST_TITLE, contextWindow: 200_000, reasoningEffort: "high" },
  });

  await db.memberAgentConversationUserMessage.createMany({
    data: turns.map(({ turn, askedAt }) => ({
      id: userMessageId(turn),
      conversationId: CONVERSATION_ID,
      authorId: BRUNO_MEMBER_ID,
      content: promptDocument([promptParagraph(PROMPTS[turn])]),
      createdAt: new Date(askedAt),
      updatedAt: new Date(askedAt),
    })),
  });

  await db.memberAgentConversationAssistantMessage.createMany({
    data: turns.map(({ turn, repliedAt, finishedAt, message, rows }) => ({
      id: assistantMessageId(turn),
      conversationId: CONVERSATION_ID,
      triggeredById: BRUNO_MEMBER_ID,
      ...transcriptMessageData({ message, rows, seededAt: new Date(finishedAt) }),
      modelProvider: "AnthropicClaudeCode" as const,
      modelId: "claude-opus-4-5",
      reasoningEffort: "high" as const,
      createdAt: new Date(repliedAt),
      updatedAt: new Date(finishedAt),
    })),
  });

  await db.memberAgentConversationEvent.createMany({
    data: turns.flatMap(({ turn, askedAt, assistantEventId }) => {
      const userEventId = deterministicUlid(askedAt, userMessageId(turn));

      return [
        {
          id: userEventId,
          conversationId: CONVERSATION_ID,
          sortPath: userEventId,
          userMessageId: userMessageId(turn),
        },
        {
          id: assistantEventId,
          conversationId: CONVERSATION_ID,
          sortPath: assistantEventId,
          assistantMessageId: assistantMessageId(turn),
        },
      ];
    }),
  });
  await insertTranscriptRows({ tx: db, rows: turns.map(({ rows }) => rows) });

  await db.memberAgentConversation.update({
    where: { id: CONVERSATION_ID },
    data: { lastRespondedAt, lastMessageAt: lastRespondedAt },
  });
  await db.$queryRaw(ensureConversationStateSql([CONVERSATION_ID]));
  await db.memberAgentConversationState.update({
    where: { id: CONVERSATION_ID },
    data: { eventCount: TURN_COUNT * 2, messageCount: TURN_COUNT * 2 },
  });

  console.log(`Replaced ${removed} and wrote ${TURN_COUNT} coding turns to ${CONVERSATION_ID}.`);
};

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
