import type { PrismaClient } from "@reintersect/database/generatedClient";
import {
  ASSISTANT_VARIANTS,
  KITCHEN_SINK_CONVERSATION_ID,
  labelPrompt,
  PENDING_CHOICE_CONVERSATION_ID,
  PENDING_CHOICE_MESSAGE_ID,
  PENDING_CHOICE_PROMPT,
  PENDING_CONNECT_CONVERSATION_ID,
  PENDING_CONNECT_MESSAGE_ID,
  PENDING_CONNECT_PROMPT,
  PROMPT_VARIANTS,
  pendingChoiceMessage,
  pendingConnectMessage,
  variantPromptId,
} from "@reintersect/database/agentFixtures";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import {
  insertTranscriptRows,
  transcriptMessageData,
} from "@reintersect/database/agentTranscript/prisma";
import { deterministicUlid } from "@reintersect/database/ulid";
import { seedAgentListStates } from "./agentListStates";
import { seedOwnerParticipantRows, seedSharedConversations } from "./agentShares";
import { AUSTIN_MEMBER_ID, BRUNO_USER_ID, FABIA_USER_ID } from "./ids";

const BASE_MS = Date.UTC(2026, 0, 1);
const STEP_MS = 90_000;

const SYSTEM_EVENT_ID = "ltkssystemevent1";

interface TimelineEntry {
  at: number;
  userMessageId?: string;
  assistantMessageId?: string;
  systemEventId?: string;
}

const kitchenSinkTimeline = (): TimelineEntry[] => {
  const variantEntries = ASSISTANT_VARIANTS.flatMap(({ id }) => [
    { userMessageId: variantPromptId(id) },
    { assistantMessageId: id },
  ]);
  const promptEntries = PROMPT_VARIANTS.map(({ id }) => ({ userMessageId: id }));
  const ordered = [
    ...variantEntries.slice(0, 8),
    { systemEventId: SYSTEM_EVENT_ID },
    ...variantEntries.slice(8),
    ...promptEntries,
  ];

  return ordered.map((entry, index) => ({ ...entry, at: BASE_MS + index * STEP_MS }));
};

const eventRow = (conversationId: string, entry: TimelineEntry) => {
  const seed = entry.userMessageId ?? entry.assistantMessageId ?? entry.systemEventId ?? "";
  const id = deterministicUlid(entry.at, seed);

  return {
    id,
    conversationId,
    sortPath: id,
    userMessageId: entry.userMessageId ?? null,
    assistantMessageId: entry.assistantMessageId ?? null,
    systemEventId: entry.systemEventId ?? null,
  };
};

const FEEDBACK = [
  { variantIndex: 3, rating: "Up" as const, reason: "Exactly the level of detail I wanted." },
  { variantIndex: 11, rating: "Up" as const, reason: null },
  { variantIndex: 19, rating: "Down" as const, reason: "It invented a tool that does not exist." },
];

const messageTimestamps = (timeline: TimelineEntry[]) =>
  new Map(
    timeline.flatMap(({ at, userMessageId, assistantMessageId }) => {
      const messageId = userMessageId ?? assistantMessageId;

      return messageId === undefined ? [] : [[messageId, new Date(at)] as const];
    }),
  );

interface AgentSeedContext {
  db: PrismaClient;
  memberId: string;
  organizationId: string;
}

const seedKitchenSink = async ({ db, memberId, organizationId }: AgentSeedContext) => {
  const timeline = kitchenSinkTimeline();
  const lastAt = timeline.at(-1)?.at ?? BASE_MS;
  const timestamps = messageTimestamps(timeline);
  const timestampFor = (messageId: string) => timestamps.get(messageId) ?? new Date(BASE_MS);
  const replies = ASSISTANT_VARIANTS.map(({ id, message }) => ({
    id,
    message,
    rows: transcriptRows({
      conversationId: KITCHEN_SINK_CONVERSATION_ID,
      parentEvent: eventRow(KITCHEN_SINK_CONVERSATION_ID, {
        at: timestampFor(id).getTime(),
        assistantMessageId: id,
      }),
      message,
      settled: true,
    }),
  }));

  await db.memberAgentConversation.create({
    data: {
      id: KITCHEN_SINK_CONVERSATION_ID,
      memberId,
      organizationId,
      title: "Agent render kitchen sink",
      conversationType: "reintersect",
      modelProvider: "AnthropicClaudeCode",
      modelId: "claude-opus-4-5",
      reasoningEffort: "high",
      contextWindow: 200_000,
      lastRespondedAt: new Date(lastAt),
      lastMessageAt: new Date(lastAt),
      createdAt: new Date(BASE_MS),
      updatedAt: new Date(lastAt),
      state: {
        create: {
          eventCount: timeline.length,
          messageCount: timeline.length - 1,
          updatedAt: new Date(lastAt),
        },
      },
    },
  });

  await db.sharedMemberToMemberAgentConversation.create({
    data: {
      id: "ltkssharekitchensinkaustin",
      memberId: AUSTIN_MEMBER_ID,
      conversationId: KITCHEN_SINK_CONVERSATION_ID,
      permission: "readWrite",
      grantedById: memberId,
      createdAt: new Date(BASE_MS),
      updatedAt: new Date(BASE_MS),
    },
  });

  await db.memberAgentConversationUserMessage.createMany({
    data: [
      ...ASSISTANT_VARIANTS.map(({ id, name }) => ({
        id: variantPromptId(id),
        conversationId: KITCHEN_SINK_CONVERSATION_ID,
        authorId: memberId,
        content: labelPrompt(`Variant ${id}: ${name}`),
        createdAt: timestampFor(variantPromptId(id)),
        updatedAt: timestampFor(variantPromptId(id)),
      })),
      ...PROMPT_VARIANTS.map(({ id, content }) => ({
        id,
        conversationId: KITCHEN_SINK_CONVERSATION_ID,
        authorId: memberId,
        content,
        createdAt: timestampFor(id),
        updatedAt: timestampFor(id),
      })),
    ],
  });

  await db.memberAgentConversationAssistantMessage.createMany({
    data: replies.map(({ id, message, rows }) => ({
      id,
      conversationId: KITCHEN_SINK_CONVERSATION_ID,
      triggeredById: memberId,
      ...transcriptMessageData({ message, rows, seededAt: timestampFor(id) }),
      modelProvider: "AnthropicClaudeCode" as const,
      modelId: "claude-opus-4-5",
      reasoningEffort: "high" as const,
      createdAt: timestampFor(id),
      updatedAt: timestampFor(id),
    })),
  });

  await db.memberAgentConversationSystemEvent.create({
    data: {
      id: SYSTEM_EVENT_ID,
      conversationId: KITCHEN_SINK_CONVERSATION_ID,
      actorId: memberId,
      kind: "modelChanged",
      data: { summary: "Bruno switched this conversation to Claude Opus 4.5." },
      createdAt: new Date(BASE_MS + 8 * STEP_MS),
      updatedAt: new Date(BASE_MS + 8 * STEP_MS),
    },
  });

  await db.memberAgentConversationEvent.createMany({
    data: timeline.map((entry) => eventRow(KITCHEN_SINK_CONVERSATION_ID, entry)),
  });
  await insertTranscriptRows({ tx: db, rows: replies.map(({ rows }) => rows) });

  await db.memberAgentConversationMessageFeedback.createMany({
    data: FEEDBACK.map(({ variantIndex, rating, reason }) => ({
      id: `ltksfeedback${variantIndex}`,
      memberId,
      assistantMessageId: ASSISTANT_VARIANTS[variantIndex].id,
      rating,
      reason,
    })),
  });

  await db.memberAgentConversationRead.create({
    data: {
      id: "ltkskitchensinkread",
      memberId,
      conversationId: KITCHEN_SINK_CONVERSATION_ID,
      lastReadAt: new Date(lastAt + STEP_MS),
    },
  });
};

interface PendingConversationOptions {
  id: string;
  title: string;
  promptId: string;
  prompt: ReturnType<typeof labelPrompt>;
  assistantMessageId: string;
  message: PrismaJson.VercelAIUIMessage;
}

const seedPendingConversation = async (
  { db, memberId, organizationId }: AgentSeedContext,
  options: PendingConversationOptions,
) => {
  const askedAt = BASE_MS + 30 * STEP_MS;
  const answeredAt = askedAt + 20_000;
  const replyEvent = eventRow(options.id, {
    at: answeredAt,
    assistantMessageId: options.assistantMessageId,
  });
  const rows = transcriptRows({
    conversationId: options.id,
    parentEvent: replyEvent,
    message: options.message,
    settled: true,
  });

  await db.memberAgentConversation.create({
    data: {
      id: options.id,
      memberId,
      organizationId,
      title: options.title,
      conversationType: "reintersect",
      modelProvider: "AnthropicClaudeCode",
      modelId: "claude-opus-4-5",
      lastRespondedAt: new Date(answeredAt),
      lastMessageAt: new Date(answeredAt),
      createdAt: new Date(askedAt),
      updatedAt: new Date(answeredAt),
      state: { create: { eventCount: 2, messageCount: 2, updatedAt: new Date(answeredAt) } },
    },
  });

  await db.memberAgentConversationUserMessage.create({
    data: {
      id: options.promptId,
      conversationId: options.id,
      authorId: memberId,
      content: options.prompt,
      createdAt: new Date(askedAt),
    },
  });

  await db.memberAgentConversationAssistantMessage.create({
    data: {
      id: options.assistantMessageId,
      conversationId: options.id,
      triggeredById: memberId,
      ...transcriptMessageData({
        message: options.message,
        rows,
        seededAt: new Date(answeredAt),
      }),
      modelProvider: "AnthropicClaudeCode",
      modelId: "claude-opus-4-5",
      createdAt: new Date(answeredAt),
    },
  });

  await db.memberAgentConversationEvent.createMany({
    data: [eventRow(options.id, { at: askedAt, userMessageId: options.promptId }), replyEvent],
  });
  await insertTranscriptRows({ tx: db, rows: [rows] });
};

interface SeedAgentConversationsOptions {
  db: PrismaClient;
  memberId: string;
}

export const seedAgentConversations = async ({ db, memberId }: SeedAgentConversationsOptions) => {
  const { organizationId } = await db.member.findUniqueOrThrow({
    where: { id: memberId },
    select: { organizationId: true },
  });
  const context = { db, memberId, organizationId };

  await seedKitchenSink(context);

  await seedPendingConversation(context, {
    id: PENDING_CHOICE_CONVERSATION_ID,
    title: "Waiting on your answers",
    promptId: "ltkspendchoiceu1",
    prompt: PENDING_CHOICE_PROMPT,
    assistantMessageId: PENDING_CHOICE_MESSAGE_ID,
    message: pendingChoiceMessage(),
  });

  await seedPendingConversation(context, {
    id: PENDING_CONNECT_CONVERSATION_ID,
    title: "Waiting on a connection",
    promptId: "ltkspendconnectu1",
    prompt: PENDING_CONNECT_PROMPT,
    assistantMessageId: PENDING_CONNECT_MESSAGE_ID,
    message: pendingConnectMessage(),
  });

  await seedAgentListStates({ db, memberId, organizationId });
  await seedSharedConversations({ db, organizationId });
  await seedOwnerParticipantRows(db);
  await seedFixtureModelAuth(db);
};

const FIXTURE_MODEL_AUTH_ROWS = [
  { id: "ltksmodelauthbruno", userId: BRUNO_USER_ID },
  { id: "ltksmodelauthfabia", userId: FABIA_USER_ID },
] as const;

const seedFixtureModelAuth = async (db: PrismaClient) => {
  for (const { id, userId } of FIXTURE_MODEL_AUTH_ROWS) {
    await db.thirdPartyModelAuth.upsert({
      where: { id },
      create: {
        id,
        userId,
        provider: "AnthropicClaudeCode",
        providerAccountId: "fixture@reintersect.dev",
        accountEmail: "fixture@reintersect.dev",
      },
      update: { refreshFailedAt: null },
    });
  }
};
