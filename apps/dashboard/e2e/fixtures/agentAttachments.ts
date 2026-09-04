import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
const prisma = new PrismaClient({ adapter });

export const getConversationAttachments = async (conversationId: string) => {
  const rows = await prisma.memberAgentConversationAttachment.findMany({
    where: {
      OR: [{ userMessage: { conversationId } }, { assistantMessage: { conversationId } }],
    },
    orderBy: { position: "asc" },
    select: {
      position: true,
      userMessageId: true,
      fileUpload: { select: { fileName: true, mimeType: true, objectUrl: true, status: true } },
    },
  });

  return rows.map(({ fileUpload, position, userMessageId }) => ({
    fileName: fileUpload.fileName,
    mimeType: fileUpload.mimeType,
    objectUrl: fileUpload.objectUrl,
    position,
    status: fileUpload.status,
    userMessageId,
  }));
};

export const countDraftUploads = (memberId: string) =>
  prisma.fileUpload.count({
    where: {
      memberId,
      agentAttachmentSource: { not: null },
      agentConversationAttachment: { is: null },
    },
  });
