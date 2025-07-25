-- CreateTable
CREATE TABLE "MemberChatMessageReaction" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,

    CONSTRAINT "MemberChatMessageReaction_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "MemberChatMessageReaction" ADD CONSTRAINT "MemberChatMessageReaction_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "MemberChatMessage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberChatMessageReaction" ADD CONSTRAINT "MemberChatMessageReaction_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
