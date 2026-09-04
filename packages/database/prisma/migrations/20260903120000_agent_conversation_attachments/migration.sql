CREATE TYPE "AgentAttachmentSource" AS ENUM ('Picker', 'Drop', 'Clipboard', 'LongText', 'Screenshot', 'Agent');

ALTER TABLE "fileUploads"
ADD COLUMN "agentAttachmentSource" "AgentAttachmentSource";

CREATE TABLE "MemberAgentConversationAttachment" (
    "id" TEXT NOT NULL,
    "fileUploadId" TEXT NOT NULL,
    "userMessageId" TEXT,
    "assistantMessageId" TEXT,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberAgentConversationAttachment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MemberAgentConversationAttachment_message_owner_check" CHECK (
        ("userMessageId" IS NOT NULL AND "assistantMessageId" IS NULL)
        OR ("userMessageId" IS NULL AND "assistantMessageId" IS NOT NULL)
    )
);

CREATE UNIQUE INDEX "MemberAgentConversationAttachment_fileUploadId_key"
ON "MemberAgentConversationAttachment"("fileUploadId");

CREATE UNIQUE INDEX "MemberAgentConversationAttachment_userMessageId_position_key"
ON "MemberAgentConversationAttachment"("userMessageId", "position");

CREATE UNIQUE INDEX "MemberAgentConversationAttachment_assistantMessageId_positi_key"
ON "MemberAgentConversationAttachment"("assistantMessageId", "position");

CREATE INDEX "MemberAgentConversationAttachment_userMessageId_idx"
ON "MemberAgentConversationAttachment"("userMessageId");

CREATE INDEX "MemberAgentConversationAttachment_assistantMessageId_idx"
ON "MemberAgentConversationAttachment"("assistantMessageId");

ALTER TABLE "MemberAgentConversationAttachment"
ADD CONSTRAINT "MemberAgentConversationAttachment_fileUploadId_fkey"
FOREIGN KEY ("fileUploadId") REFERENCES "fileUploads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "MemberAgentConversationAttachment"
ADD CONSTRAINT "MemberAgentConversationAttachment_userMessageId_fkey"
FOREIGN KEY ("userMessageId") REFERENCES "MemberAgentConversationUserMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "MemberAgentConversationAttachment"
ADD CONSTRAINT "MemberAgentConversationAttachment_assistantMessageId_fkey"
FOREIGN KEY ("assistantMessageId") REFERENCES "MemberAgentConversationAssistantMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
