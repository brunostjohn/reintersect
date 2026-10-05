import { createId } from "@paralleldrive/cuid2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import {
  type AgentFixturePart,
  assistantMessage,
  messageTiming,
  promptDocument,
  promptParagraph,
  stepStart,
  textPart,
} from "@reintersect/database/agentFixtures";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import {
  insertTranscriptRows,
  transcriptMessageData,
} from "@reintersect/database/agentTranscript/prisma";
import { deterministicUlid } from "@reintersect/database/ulid";
import { codingChainParts } from "$lib/components/agents/parts/codingShowcaseFixtures";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
const prisma = new PrismaClient({ adapter });

const MODEL_ID = "claude-opus-4-5";
const TURN_DURATION_MS = 42_000;
const USER_PROMPT = "Open the repository and ship the coding showcase.";
const ASSISTANT_REPLY = "The branch is pushed and the draft pull request is open.";

const seededChainParts = codingChainParts.map(({ type, toolCallId, input, output }) => ({
  type,
  state: "output-available" as const,
  toolCallId,
  input,
  output,
}));

export const CODING_CHAIN_ROW_COUNT = codingChainParts.length;
export const CODING_REPOSITORY_STEP_INDEX = codingChainParts.findIndex(
  ({ type }) => type === "tool-OpenRepository",
);
export const CODING_COMMAND_STEP_INDEX = codingChainParts.findIndex(
  ({ type }) => type === "tool-RunCommand",
);
export const CODING_COMMAND_ID = "showcase-command-completed";
export const CODING_COMMAND_STATUS = "completed";
export const CODING_COMMAND_OUTPUT_LINE = "12 tests passed";
export const CODING_PULL_REQUEST_URL = "https://github.com/reintersect/reintersect/pull/1427";

interface CreateSeededCodingConversationOptions {
  memberId: string;
  organizationId: string;
  title: string;
  parts?: ReadonlyArray<AgentFixturePart>;
}

export const createSeededCodingConversation = async ({
  memberId,
  organizationId,
  title,
  parts = seededChainParts,
}: CreateSeededCodingConversationOptions) => {
  const respondedAtMs = Date.now();
  const askedAtMs = respondedAtMs - TURN_DURATION_MS;
  const askedAt = new Date(askedAtMs);
  const respondedAt = new Date(respondedAtMs);

  const conversation = await prisma.memberAgentConversation.create({
    data: {
      id: createId(),
      memberId,
      organizationId,
      title,
      hasError: false,
      ongoingStreamId: null,
      modelProvider: "AnthropicClaudeCode",
      modelId: MODEL_ID,
      lastRespondedAt: respondedAt,
      lastMessageAt: respondedAt,
      participants: { create: { memberId, lastParticipatedAt: respondedAt } },
    },
    select: { id: true },
  });

  const userMessage = await prisma.memberAgentConversationUserMessage.create({
    data: {
      id: createId(),
      conversationId: conversation.id,
      authorId: memberId,
      content: promptDocument([promptParagraph(USER_PROMPT)]),
      createdAt: askedAt,
    },
    select: { id: true },
  });

  const assistantMessageId = createId();
  const assistantEventId = deterministicUlid(respondedAtMs, assistantMessageId);
  const message = assistantMessage({
    id: assistantMessageId,
    parts: [stepStart(askedAtMs), ...parts, textPart(ASSISTANT_REPLY)],
    timing: messageTiming({ startedAt: askedAtMs, steps: 1, stepMs: TURN_DURATION_MS }),
  });
  const rows = transcriptRows({
    conversationId: conversation.id,
    parentEvent: { id: assistantEventId, sortPath: assistantEventId },
    message,
    settled: true,
  });

  await prisma.memberAgentConversationAssistantMessage.create({
    data: {
      id: assistantMessageId,
      conversationId: conversation.id,
      triggeredById: memberId,
      ...transcriptMessageData({ message, rows, seededAt: respondedAt }),
      modelProvider: "AnthropicClaudeCode",
      modelId: MODEL_ID,
      createdAt: respondedAt,
    },
  });

  await prisma.memberAgentConversationEvent.createMany({
    data: [
      {
        id: deterministicUlid(askedAtMs, userMessage.id),
        conversationId: conversation.id,
        sortPath: deterministicUlid(askedAtMs, userMessage.id),
        userMessageId: userMessage.id,
      },
      {
        id: assistantEventId,
        conversationId: conversation.id,
        sortPath: assistantEventId,
        assistantMessageId,
      },
    ],
  });
  await insertTranscriptRows({ tx: prisma, rows: [rows] });

  await prisma.memberAgentConversation.update({
    where: { id: conversation.id },
    data: { eventCount: 2, messageCount: 2, lastMessageAt: respondedAt },
  });

  return {
    id: conversation.id,
    assistantMessageId,
    cleanup: async () => {
      await prisma.memberAgentConversation.deleteMany({ where: { id: conversation.id } });
    },
  };
};
