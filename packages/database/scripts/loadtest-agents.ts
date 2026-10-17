import { PrismaPg } from "@prisma/adapter-pg";
import { BRUNO_MEMBER_ID, PrismaClient } from "@reintersect/database";
import {
  type AssistantWeight,
  assistantMessage,
  assistantWeightAt,
  everyShikiBlock,
  heavyPrompt,
  inlineMentions,
  katexBlock,
  longReasoningPart,
  longTokenParagraph,
  markdownImage,
  mermaidFlowchart,
  messageTiming,
  multiExecutePart,
  nestedList,
  prose,
  reasoningPart,
  searchToolsPart,
  shikiBlock,
  stepStart,
  textPart,
  transcriptShape,
  userWeightAt,
  wideTable,
  workbenchPart,
} from "@reintersect/database/agentFixtures";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import {
  insertTranscriptRows,
  transcriptMessageData,
} from "@reintersect/database/agentTranscript/prisma";
import { ensureConversationStateSql } from "@reintersect/database/turnState";
import { deterministicUlid } from "@reintersect/database/ulid";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

export const LOADTEST_AGENT_CONVERSATION_ID = "loadtestagentconversation";

const ID_PREFIX = "ltheavy";
const LOADTEST_TITLE = "Load-test agent conversation";
const TURN_COUNT = Number(process.env.LOADTEST_AGENT_TURNS ?? 120);
const SHAPE = transcriptShape(process.env.LOADTEST_AGENT_SHAPE);
const FORCED_MONSTER_TURNS = new Set([TURN_COUNT - 5]);
const BASE_MS = Date.UTC(2026, 0, 1);
const TURN_STEP_MS = 120_000;

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const userMessageId = (index: number) => `${ID_PREFIX}u${String(index).padStart(4, "0")}`;
const assistantMessageId = (index: number) => `${ID_PREFIX}a${String(index).padStart(4, "0")}`;

const MARKDOWN_BY_WEIGHT: Record<AssistantWeight, (index: number) => string> = {
  acknowledgement: (index) => prose({ paragraphs: 1, seed: index }),
  terse: (index) => `${prose({ paragraphs: 2, seed: index })}\n\n${inlineMentions()}`,
  median: (index) =>
    [
      `## Answer for turn ${index}`,
      prose({ paragraphs: 3, seed: index }),
      shikiBlock({ language: "ts", index, lines: 8 }),
      prose({ paragraphs: 1, seed: index + 1 }),
    ].join("\n\n"),
  long: (index) =>
    [
      `## Answer for turn ${index}`,
      prose({ paragraphs: 4, seed: index }),
      wideTable(6),
      shikiBlock({ language: "python", index, lines: 16 }),
      nestedList(4),
      prose({ paragraphs: 2, seed: index + 2 }),
    ].join("\n\n"),
  heavy: (index) =>
    [
      `## Answer for turn ${index}`,
      prose({ paragraphs: 6, seed: index }),
      everyShikiBlock(index),
      wideTable(10),
      katexBlock(),
      prose({ paragraphs: 3, seed: index + 3 }),
    ].join("\n\n"),
  monster: (index) =>
    [
      `## Answer for turn ${index}`,
      prose({ paragraphs: 8, seed: index }),
      everyShikiBlock(index),
      mermaidFlowchart(),
      wideTable(24),
      markdownImage(index),
      shikiBlock({ language: "rust", index, lines: 40 }),
      longTokenParagraph(),
      prose({ paragraphs: 6, seed: index + 5 }),
    ].join("\n\n"),
};

const CHAIN_STEPS: Record<AssistantWeight, number> = {
  acknowledgement: 1,
  terse: 1,
  median: 1,
  long: 2,
  heavy: 2,
  monster: 3,
};

const chainParts = (weight: AssistantWeight, index: number) => {
  if (weight === "acknowledgement") return [];
  if (weight === "terse") return [reasoningPart({ shape: "closedHeadingOnly", state: "done" })];
  if (weight === "median") {
    return [
      reasoningPart({ shape: "descriptiveWithDetail", state: "done" }),
      searchToolsPart({ state: "output-available", subject: "single", ordinal: index }),
    ];
  }
  if (weight === "long") {
    return [
      longReasoningPart(index),
      searchToolsPart({ state: "output-available", subject: "many", ordinal: index }),
      multiExecutePart({ state: "output-available", spread: "repeated", ordinal: index }),
    ];
  }

  return [
    longReasoningPart(index),
    searchToolsPart({ state: "output-available", subject: "many", ordinal: index }),
    multiExecutePart({ state: "output-available", spread: "spread", ordinal: index }),
    workbenchPart({ state: "output-available", thought: "punctuated", ordinal: index }),
    reasoningPart({ shape: "plainWithDetail", state: "done" }),
  ];
};

const heavyAssistantMessage = (index: number) => {
  const weight = FORCED_MONSTER_TURNS.has(index)
    ? "monster"
    : assistantWeightAt({ shape: SHAPE, index });

  return assistantMessage({
    id: assistantMessageId(index),
    parts: [stepStart(), ...chainParts(weight, index), textPart(MARKDOWN_BY_WEIGHT[weight](index))],
    timing: messageTiming({
      startedAt: BASE_MS + index * TURN_STEP_MS,
      steps: CHAIN_STEPS[weight],
      stepMs: 3000 + (index % 7) * 900,
    }),
  });
};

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
    await db.memberAgentConversation.deleteMany({
      where: { id: LOADTEST_AGENT_CONVERSATION_ID },
    });
    console.log(`Removed ${removed} load-test agent events and the conversation.`);
    return;
  }

  const member = await db.member.findUnique({
    where: { id: BRUNO_MEMBER_ID },
    select: { id: true, organizationId: true },
  });
  if (member === null) {
    throw new Error("Seeded Bruno member not found — run the normal seed first.");
  }

  await db.memberAgentConversation.upsert({
    where: { id: LOADTEST_AGENT_CONVERSATION_ID },
    create: {
      id: LOADTEST_AGENT_CONVERSATION_ID,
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
    data: Array.from({ length: TURN_COUNT }, (_unused, index) => {
      const createdAt = new Date(BASE_MS + index * TURN_STEP_MS);

      return {
        id: userMessageId(index),
        conversationId: LOADTEST_AGENT_CONVERSATION_ID,
        authorId: BRUNO_MEMBER_ID,
        content: heavyPrompt({ index, weight: userWeightAt({ shape: SHAPE, index }) }),
        createdAt,
        updatedAt: createdAt,
      };
    }),
  });

  const replies = Array.from({ length: TURN_COUNT }, (_unused, index) => {
    const answeredAt = BASE_MS + index * TURN_STEP_MS + 30_000;
    const eventId = deterministicUlid(answeredAt, assistantMessageId(index));
    const message = heavyAssistantMessage(index);

    return {
      index,
      createdAt: new Date(answeredAt),
      message,
      rows: transcriptRows({
        conversationId: LOADTEST_AGENT_CONVERSATION_ID,
        parentEvent: { id: eventId, sortPath: eventId },
        message,
        settled: true,
      }),
    };
  });

  await db.memberAgentConversationAssistantMessage.createMany({
    data: replies.map(({ index, createdAt, message, rows }) => ({
      id: assistantMessageId(index),
      conversationId: LOADTEST_AGENT_CONVERSATION_ID,
      triggeredById: BRUNO_MEMBER_ID,
      ...transcriptMessageData({ message, rows, seededAt: createdAt }),
      modelProvider: "AnthropicClaudeCode" as const,
      modelId: "claude-opus-4-5",
      reasoningEffort: "high" as const,
      createdAt,
      updatedAt: createdAt,
    })),
  });

  await db.memberAgentConversationEvent.createMany({
    data: Array.from({ length: TURN_COUNT }, (_unused, index) => {
      const askedAt = BASE_MS + index * TURN_STEP_MS;
      const answeredAt = askedAt + 30_000;

      return [
        {
          id: deterministicUlid(askedAt, userMessageId(index)),
          conversationId: LOADTEST_AGENT_CONVERSATION_ID,
          sortPath: deterministicUlid(askedAt, userMessageId(index)),
          userMessageId: userMessageId(index),
        },
        {
          id: deterministicUlid(answeredAt, assistantMessageId(index)),
          conversationId: LOADTEST_AGENT_CONVERSATION_ID,
          sortPath: deterministicUlid(answeredAt, assistantMessageId(index)),
          assistantMessageId: assistantMessageId(index),
        },
      ];
    }).flat(),
  });
  await insertTranscriptRows({ tx: db, rows: replies.map(({ rows }) => rows) });

  const lastRespondedAt = new Date(BASE_MS + (TURN_COUNT - 1) * TURN_STEP_MS + 30_000);

  await db.memberAgentConversation.update({
    where: { id: LOADTEST_AGENT_CONVERSATION_ID },
    data: { lastRespondedAt, lastMessageAt: lastRespondedAt },
  });
  await db.$queryRaw(ensureConversationStateSql([LOADTEST_AGENT_CONVERSATION_ID]));
  await db.memberAgentConversationState.update({
    where: { id: LOADTEST_AGENT_CONVERSATION_ID },
    data: { eventCount: TURN_COUNT * 2, messageCount: TURN_COUNT * 2 },
  });

  console.log(
    `Replaced ${removed} and wrote ${TURN_COUNT * 2} ${SHAPE} agent events to ${LOADTEST_AGENT_CONVERSATION_ID}.`,
  );
};

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
