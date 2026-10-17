import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import {
  insertTranscriptRows,
  transcriptMessageData,
} from "@reintersect/database/agentTranscript/prisma";
import {
  conversationTurnState,
  conversationTurnStateSelect,
} from "@reintersect/database/turnState";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
const prisma = new PrismaClient({ adapter });

export const emptyStoppedAssistantMessage = async (conversationId: string) => {
  const { id } = await prisma.memberAgentConversationAssistantMessage.findFirstOrThrow({
    where: { conversationId },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  const parentEvent = await prisma.memberAgentConversationEvent.findUniqueOrThrow({
    where: { assistantMessageId: id },
    select: { id: true, sortPath: true },
  });
  const message = { id, parts: [] };
  const rows = transcriptRows({ conversationId, parentEvent, message, settled: true });

  await prisma.$transaction(async (tx) => {
    await tx.memberAgentConversationAssistantSegment.deleteMany({
      where: { assistantMessageId: id },
    });
    await tx.memberAgentConversationAssistantItem.deleteMany({ where: { assistantMessageId: id } });
    await tx.memberAgentConversationAssistantMessage.update({
      where: { id },
      data: transcriptMessageData({ message, rows, seededAt: new Date() }),
    });
    await insertTranscriptRows({ tx, rows: [rows] });
  });
};

export const getQueuedMessages = async (conversationId: string) =>
  prisma.memberAgentConversationQueuedMessage.findMany({
    where: { conversationId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      kind: true,
      status: true,
      consumedAt: true,
    },
  });

export const getConversationQueueState = async (conversationId: string) => {
  const conversation = await prisma.memberAgentConversation.findUniqueOrThrow({
    where: { id: conversationId },
    select: conversationTurnStateSelect,
  });
  const { queuePausedAt, hasError, ongoingStreamId } = conversationTurnState(conversation);

  return { queuePausedAt, hasError, ongoingStreamId };
};
