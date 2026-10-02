import { createId } from "@paralleldrive/cuid2";
import { PrismaPg } from "@prisma/adapter-pg";
import { type ModelProvider, PrismaClient } from "@reintersect/database";
import {
  type AgentFixturePart,
  assistantMessage,
  HARNESS_CLAUDE_ACTIVITY_PARTS,
  HARNESS_CLAUDE_TURN_PARTS,
  HARNESS_CODEX_TURN_PARTS,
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

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
const prisma = new PrismaClient({ adapter });

const TURN_DURATION_MS = 42_000;
const USER_PROMPT = "Run the spike in the workspace and tell me what changed.";
const ACTIVITY_REPLY = "The tick loop and the subagent are both running in the background.";

export const HARNESS_NOTES_PATH = "spike-notes.md";
export const HARNESS_COMMAND = "uname -a && ls -la";
export const HARNESS_COMMAND_OUTPUT_LINE = "total 4";
export const HARNESS_SUBAGENT_DESCRIPTION = "list files in cwd";
export const HARNESS_SUBAGENT_BRIEF = "List the files in the current directory";

interface SeededHarnessTurn {
  conversationType: "claudeCode" | "codex";
  modelProvider: ModelProvider;
  modelId: string;
  parts: ReadonlyArray<AgentFixturePart>;
}

const SEEDED_HARNESS_TURNS = {
  claudeCode: {
    conversationType: "claudeCode",
    modelProvider: "AnthropicClaudeCode",
    modelId: "fixture:echo",
    parts: HARNESS_CLAUDE_TURN_PARTS,
  },
  codex: {
    conversationType: "codex",
    modelProvider: "OpenAICodex",
    modelId: "fixture:codex",
    parts: HARNESS_CODEX_TURN_PARTS,
  },
  claudeCodeActivity: {
    conversationType: "claudeCode",
    modelProvider: "AnthropicClaudeCode",
    modelId: "fixture:echo",
    parts: [...HARNESS_CLAUDE_ACTIVITY_PARTS, stepStart(), textPart(ACTIVITY_REPLY)],
  },
} satisfies Record<string, SeededHarnessTurn>;

export type SeededHarnessTurnName = keyof typeof SEEDED_HARNESS_TURNS;

interface CreateSeededHarnessConversationOptions {
  memberId: string;
  organizationId: string;
  title: string;
  turn: SeededHarnessTurnName;
}

export const createSeededHarnessConversation = async ({
  memberId,
  organizationId,
  title,
  turn,
}: CreateSeededHarnessConversationOptions) => {
  const { conversationType, modelProvider, modelId, parts } = SEEDED_HARNESS_TURNS[turn];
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
      conversationType,
      hasError: false,
      ongoingStreamId: null,
      modelProvider,
      modelId,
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
  const message = assistantMessage({ id: assistantMessageId, parts: [...parts] });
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
      modelProvider,
      modelId,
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
    turnRowCount: rows.segments.length + 1,
    cleanup: async () => {
      await prisma.memberAgentConversation.deleteMany({ where: { id: conversation.id } });
    },
  };
};
