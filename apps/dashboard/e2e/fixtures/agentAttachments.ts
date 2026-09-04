import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
const prisma = new PrismaClient({ adapter });

export const getConversationAttachments = async (conversationId: string) => {
  const rows = await prisma.memberAgentConversationAttachment.findMany({
    where: {
      OR: [{ userMessage: { conversationId } }, { assistantMessage: { conversationId } }],
    },
    orderBy: { position: "asc" },
    select: {
      fileUploadId: true,
      position: true,
      userMessageId: true,
      fileUpload: { select: { fileName: true, mimeType: true, objectUrl: true, status: true } },
    },
  });

  return rows.map(({ fileUpload, fileUploadId, position, userMessageId }) => ({
    fileUploadId,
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

export const getDraftAttachments = (memberId: string, conversationId: string) =>
  prisma.fileUpload.findMany({
    where: {
      memberId,
      objectUrl: { contains: `/${conversationId}/` },
      agentAttachmentSource: { not: null },
      agentConversationAttachment: { is: null },
    },
    select: { id: true, locationId: true },
  });

interface SetDraftAttachmentStatusOptions {
  readonly memberId: string;
  readonly attachmentIds: readonly string[];
  readonly status: "Pending" | "Uploaded";
}

export const setDraftAttachmentStatus = ({
  memberId,
  attachmentIds,
  status,
}: SetDraftAttachmentStatusOptions) =>
  prisma.fileUpload.updateMany({
    where: { memberId, id: { in: [...attachmentIds] }, agentConversationAttachment: { is: null } },
    data: { status },
  });

export const withConversationWriteHeld = async (
  conversationId: string,
  operation: () => Promise<void>,
) => {
  const lockClient = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 }),
  });

  try {
    await lockClient.$transaction(
      async (tx) => {
        await tx.$queryRaw(
          Prisma.sql`SELECT "id" FROM "MemberAgentConversation" WHERE "id" = ${conversationId} FOR UPDATE`,
        );
        await operation();
      },
      { timeout: 30_000 },
    );
  } finally {
    await lockClient.$disconnect();
  }
};

export const getConversationMessageCounts = async (conversationId: string) => ({
  user: await prisma.memberAgentConversationUserMessage.count({ where: { conversationId } }),
  assistant: await prisma.memberAgentConversationAssistantMessage.count({
    where: { conversationId },
  }),
});
