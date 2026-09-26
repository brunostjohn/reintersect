import { createId } from "@paralleldrive/cuid2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import {
  assistantMessage,
  promptDocument,
  promptParagraph,
  textPart,
} from "@reintersect/database/agentFixtures";
import { deterministicUlid } from "@reintersect/database/ulid";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
const prisma = new PrismaClient({ adapter });

const TURN_DURATION_MS = 4000;

interface CreateCitedAgentConversationOptions {
  memberId: string;
  organizationId: string;
  title: string;
  prompt: string;
  reply: string;
}

export const createCitedAgentConversation = async ({
  memberId,
  organizationId,
  title,
  prompt,
  reply,
}: CreateCitedAgentConversationOptions) => {
  const respondedAtMs = Date.now();
  const askedAtMs = respondedAtMs - TURN_DURATION_MS;
  const respondedAt = new Date(respondedAtMs);

  const conversation = await prisma.memberAgentConversation.create({
    data: {
      id: createId(),
      memberId,
      organizationId,
      title,
      hasError: false,
      ongoingStreamId: null,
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
      content: promptDocument([promptParagraph(prompt)]),
      createdAt: new Date(askedAtMs),
    },
    select: { id: true },
  });

  const assistantMessageId = createId();

  await prisma.memberAgentConversationAssistantMessage.create({
    data: {
      id: assistantMessageId,
      conversationId: conversation.id,
      triggeredById: memberId,
      message: assistantMessage({ id: assistantMessageId, parts: [textPart(reply)] }),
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
        id: deterministicUlid(respondedAtMs, assistantMessageId),
        conversationId: conversation.id,
        sortPath: deterministicUlid(respondedAtMs, assistantMessageId),
        assistantMessageId,
      },
    ],
  });

  await prisma.memberAgentConversation.update({
    where: { id: conversation.id },
    data: { eventCount: 2, messageCount: 2 },
  });

  return {
    id: conversation.id,
    cleanup: async () => {
      await prisma.memberAgentConversation.deleteMany({ where: { id: conversation.id } });
    },
  };
};
