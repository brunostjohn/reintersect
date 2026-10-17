SET LOCAL lock_timeout = '5s';
-- CreateTable
CREATE TABLE "MemberAgentConversationState" (
    "id" TEXT NOT NULL,
    "ongoingStreamId" TEXT,
    "generationRequestedAt" TIMESTAMP(3),
    "generationRequestedById" TEXT,
    "hasError" BOOLEAN NOT NULL DEFAULT false,
    "queuePausedAt" TIMESTAMP(3),
    "eventCount" INTEGER NOT NULL DEFAULT 0,
    "messageCount" INTEGER NOT NULL DEFAULT 0,
    "todos" JSONB,
    "todoListVersion" TEXT,
    "todoListCompletedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberAgentConversationState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppStreamActivity" (
    "id" TEXT NOT NULL,
    "lastEventAt" TIMESTAMP(3),
    "eventCount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppStreamActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberPresence" (
    "id" TEXT NOT NULL,
    "presenceOverride" "MemberPresenceOverride",
    "presenceOverrideUntil" TIMESTAMP(3),
    "customStatusEmoji" TEXT,
    "customStatusText" TEXT,
    "customStatusUntil" TIMESTAMP(3),
    "inCallSince" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberPresence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamHead" (
    "id" TEXT NOT NULL,
    "latestStreamEntryId" TEXT,
    "latestActivityId" TEXT,
    "postCount" INTEGER NOT NULL DEFAULT 0,
    "eventCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamHead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMessageBoardPostCounts" (
    "id" TEXT NOT NULL,
    "commentCount" INTEGER NOT NULL DEFAULT 0,
    "eventCount" INTEGER NOT NULL DEFAULT 0,
    "appEventCount" INTEGER NOT NULL DEFAULT 0,
    "lastAppEventAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamMessageBoardPostCounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMemberReadState" (
    "id" TEXT NOT NULL,
    "chatReadEntryId" TEXT,
    "lastSeenActivityId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamMemberReadState_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MemberAgentConversationState_generationRequestedById_idx" ON "MemberAgentConversationState"("generationRequestedById");

-- AddForeignKey
ALTER TABLE "MemberAgentConversationState" ADD CONSTRAINT "MemberAgentConversationState_id_fkey" FOREIGN KEY ("id") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationState" ADD CONSTRAINT "MemberAgentConversationState_generationRequestedById_fkey" FOREIGN KEY ("generationRequestedById") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppStreamActivity" ADD CONSTRAINT "AppStreamActivity_id_fkey" FOREIGN KEY ("id") REFERENCES "AppStream"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberPresence" ADD CONSTRAINT "MemberPresence_id_fkey" FOREIGN KEY ("id") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamHead" ADD CONSTRAINT "TeamHead_id_fkey" FOREIGN KEY ("id") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostCounts" ADD CONSTRAINT "TeamMessageBoardPostCounts_id_fkey" FOREIGN KEY ("id") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMemberReadState" ADD CONSTRAINT "TeamMemberReadState_id_fkey" FOREIGN KEY ("id") REFERENCES "TeamMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;
