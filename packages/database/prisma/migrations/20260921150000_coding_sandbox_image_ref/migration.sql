-- Sandboxes record the image they were created from so a new image replaces them.
ALTER TABLE "MemberAgentConversationCodingSandbox" ADD COLUMN "imageRef" TEXT;
