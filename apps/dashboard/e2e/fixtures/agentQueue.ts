import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
const prisma = new PrismaClient({ adapter });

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

export const getConversationQueueState = async (conversationId: string) =>
  prisma.memberAgentConversation.findUniqueOrThrow({
    where: { id: conversationId },
    select: {
      queuePausedAt: true,
      hasError: true,
      ongoingStreamId: true,
    },
  });
