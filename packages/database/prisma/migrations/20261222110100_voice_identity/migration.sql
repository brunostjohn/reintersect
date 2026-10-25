CREATE EXTENSION IF NOT EXISTS vector;

-- AlterTable
ALTER TABLE "Actor" ADD COLUMN     "personId" TEXT;

-- AlterTable
ALTER TABLE "AgentMemoryEntity" ADD COLUMN     "personId" TEXT;

-- AlterTable
ALTER TABLE "Call" ADD COLUMN     "origin" "CallOrigin" NOT NULL DEFAULT 'call',
ADD COLUMN     "speakerRevision" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "CallCounterpartContact" ADD COLUMN     "personId" TEXT;

-- AlterTable
ALTER TABLE "CallLiveItem" ADD COLUMN     "addresseePersonId" TEXT,
ADD COLUMN     "addresseeParticipantId" TEXT;

-- AlterTable
ALTER TABLE "CallParticipant" ADD COLUMN     "personId" TEXT,
ADD COLUMN     "deviceParticipantId" TEXT,
ADD COLUMN     "voiceIndex" INTEGER,
ADD COLUMN     "voiceResolution" "VoiceResolution",
ADD COLUMN     "voiceConfidence" DOUBLE PRECISION,
ADD COLUMN     "voiceLabeledById" TEXT,
ADD COLUMN     "voiceLabeledAt" TIMESTAMP(3),
ADD COLUMN     "roomDevice" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "MemberPromise" ADD COLUMN     "probable" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Person" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "kind" "PersonKind" NOT NULL,
    "memberId" TEXT,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "email" TEXT,
    "domain" TEXT,
    "mergedIntoId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Person_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Voiceprint" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "modelVersion" TEXT NOT NULL,
    "embedding" vector(256),
    "speechMs" INTEGER NOT NULL,
    "channel" "VoiceChannel" NOT NULL,
    "source" "VoiceprintSource" NOT NULL,
    "callId" TEXT,
    "voiceMemoId" TEXT,
    "clipKey" TEXT NOT NULL,
    "clipStartMs" INTEGER NOT NULL,
    "clipEndMs" INTEGER NOT NULL,
    "quality" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastMatchedAt" TIMESTAMP(3),

    CONSTRAINT "Voiceprint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VoiceSpeakerClip" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "callParticipantId" TEXT,
    "memoSpeakerId" TEXT,
    "clipKey" TEXT NOT NULL,
    "startMs" INTEGER NOT NULL,
    "endMs" INTEGER NOT NULL,
    "speechMs" INTEGER NOT NULL,
    "model" TEXT NOT NULL,
    "modelVersion" TEXT NOT NULL,
    "embedding" vector(256),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VoiceSpeakerClip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VoiceMemo" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "fileUploadId" TEXT NOT NULL,
    "teamId" TEXT,
    "commentId" TEXT,
    "memberChatMessageId" TEXT,
    "senderMemberId" TEXT NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "status" "VoiceMemoStatus" NOT NULL DEFAULT 'pending',
    "failure" TEXT,
    "attempt" INTEGER NOT NULL DEFAULT 0,
    "transcriptRevision" INTEGER NOT NULL DEFAULT 0,
    "speakerRevision" INTEGER NOT NULL DEFAULT 0,
    "language" TEXT,
    "summary" JSONB,
    "summaryModel" TEXT,
    "summaryPromptVersion" TEXT,
    "transcribedAt" TIMESTAMP(3),
    "ambientAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VoiceMemo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VoiceMemoSpeaker" (
    "id" TEXT NOT NULL,
    "memoId" TEXT NOT NULL,
    "index" INTEGER NOT NULL,
    "personId" TEXT,
    "resolution" "VoiceResolution" NOT NULL DEFAULT 'pending',
    "confidence" DOUBLE PRECISION,
    "speechMs" INTEGER NOT NULL DEFAULT 0,
    "labeledById" TEXT,
    "labeledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VoiceMemoSpeaker_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VoiceMemoSegment" (
    "id" TEXT NOT NULL,
    "memoId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "speakerId" TEXT NOT NULL,
    "startMs" INTEGER NOT NULL,
    "endMs" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION,
    "wordCount" INTEGER NOT NULL,

    CONSTRAINT "VoiceMemoSegment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationExternalWait" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "since" TIMESTAMP(3) NOT NULL,
    "why" TEXT NOT NULL,
    "source" "PersonItemSource" NOT NULL,
    "sourceRef" TEXT NOT NULL,
    "probable" BOOLEAN NOT NULL DEFAULT false,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,
    "resolution" "PersonItemResolution",
    "resolutionRef" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConversationExternalWait_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersonPromise" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "teamId" TEXT,
    "postId" TEXT,
    "owedToMemberId" TEXT,
    "text" TEXT NOT NULL,
    "quote" TEXT,
    "dueAt" TIMESTAMP(3),
    "source" "PersonItemSource" NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "callId" TEXT,
    "voiceMemoId" TEXT,
    "probable" BOOLEAN NOT NULL DEFAULT false,
    "status" "PersonPromiseStatus" NOT NULL DEFAULT 'open',
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,
    "resolution" "PersonItemResolution",
    "resolutionRef" TEXT,
    "overdueNotifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PersonPromise_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberPromisePersonCounterpart" (
    "id" TEXT NOT NULL,
    "promiseId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberPromisePersonCounterpart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersonMergeSuggestion" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "personAId" TEXT NOT NULL,
    "personBId" TEXT NOT NULL,
    "reason" "PersonMergeReason" NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "dismissedAt" TIMESTAMP(3),
    "dismissedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonMergeSuggestion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Person_memberId_key" ON "Person"("memberId");

-- CreateIndex
CREATE INDEX "Person_organizationId_normalizedName_idx" ON "Person"("organizationId", "normalizedName");

-- CreateIndex
CREATE INDEX "Person_mergedIntoId_idx" ON "Person"("mergedIntoId");

-- CreateIndex
CREATE UNIQUE INDEX "Person_organizationId_email_key" ON "Person"("organizationId", "email");

-- CreateIndex
CREATE INDEX "Voiceprint_organizationId_model_modelVersion_idx" ON "Voiceprint"("organizationId", "model", "modelVersion");

-- CreateIndex
CREATE INDEX "Voiceprint_personId_model_channel_idx" ON "Voiceprint"("personId", "model", "channel");

-- CreateIndex
CREATE INDEX "VoiceSpeakerClip_callParticipantId_idx" ON "VoiceSpeakerClip"("callParticipantId");

-- CreateIndex
CREATE INDEX "VoiceSpeakerClip_memoSpeakerId_idx" ON "VoiceSpeakerClip"("memoSpeakerId");

-- CreateIndex
CREATE INDEX "VoiceSpeakerClip_organizationId_createdAt_idx" ON "VoiceSpeakerClip"("organizationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "VoiceMemo_fileUploadId_key" ON "VoiceMemo"("fileUploadId");

-- CreateIndex
CREATE INDEX "VoiceMemo_commentId_idx" ON "VoiceMemo"("commentId");

-- CreateIndex
CREATE INDEX "VoiceMemo_memberChatMessageId_idx" ON "VoiceMemo"("memberChatMessageId");

-- CreateIndex
CREATE INDEX "VoiceMemo_teamId_createdAt_idx" ON "VoiceMemo"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "VoiceMemo_teamId_ambientAt_idx" ON "VoiceMemo"("teamId", "ambientAt");

-- CreateIndex
CREATE INDEX "VoiceMemoSpeaker_personId_idx" ON "VoiceMemoSpeaker"("personId");

-- CreateIndex
CREATE UNIQUE INDEX "VoiceMemoSpeaker_memoId_index_key" ON "VoiceMemoSpeaker"("memoId", "index");

-- CreateIndex
CREATE INDEX "VoiceMemoSegment_speakerId_idx" ON "VoiceMemoSegment"("speakerId");

-- CreateIndex
CREATE UNIQUE INDEX "VoiceMemoSegment_memoId_seq_key" ON "VoiceMemoSegment"("memoId", "seq");

-- CreateIndex
CREATE INDEX "ConversationExternalWait_postId_resolvedAt_idx" ON "ConversationExternalWait"("postId", "resolvedAt");

-- CreateIndex
CREATE INDEX "ConversationExternalWait_personId_resolvedAt_idx" ON "ConversationExternalWait"("personId", "resolvedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ConversationExternalWait_postId_personId_sourceRef_key" ON "ConversationExternalWait"("postId", "personId", "sourceRef");

-- CreateIndex
CREATE UNIQUE INDEX "PersonPromise_sourceKey_key" ON "PersonPromise"("sourceKey");

-- CreateIndex
CREATE INDEX "PersonPromise_personId_status_idx" ON "PersonPromise"("personId", "status");

-- CreateIndex
CREATE INDEX "PersonPromise_teamId_status_dueAt_idx" ON "PersonPromise"("teamId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "PersonPromise_postId_idx" ON "PersonPromise"("postId");

-- CreateIndex
CREATE INDEX "PersonPromise_callId_idx" ON "PersonPromise"("callId");

-- CreateIndex
CREATE INDEX "MemberPromisePersonCounterpart_personId_idx" ON "MemberPromisePersonCounterpart"("personId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberPromisePersonCounterpart_promiseId_personId_key" ON "MemberPromisePersonCounterpart"("promiseId", "personId");

-- CreateIndex
CREATE INDEX "PersonMergeSuggestion_organizationId_dismissedAt_idx" ON "PersonMergeSuggestion"("organizationId", "dismissedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PersonMergeSuggestion_personAId_personBId_key" ON "PersonMergeSuggestion"("personAId", "personBId");

-- CreateIndex
CREATE INDEX "Actor_personId_idx" ON "Actor"("personId");

-- CreateIndex
CREATE INDEX "AgentMemoryEntity_personId_idx" ON "AgentMemoryEntity"("personId");

-- CreateIndex
CREATE INDEX "CallCounterpartContact_personId_idx" ON "CallCounterpartContact"("personId");

-- CreateIndex
CREATE INDEX "CallParticipant_personId_idx" ON "CallParticipant"("personId");

-- CreateIndex
CREATE INDEX "CallParticipant_deviceParticipantId_idx" ON "CallParticipant"("deviceParticipantId");

-- CreateIndex
CREATE INDEX "CallLiveItem_addresseePersonId_idx" ON "CallLiveItem"("addresseePersonId");

-- CreateIndex
CREATE INDEX "CallLiveItem_addresseeParticipantId_idx" ON "CallLiveItem"("addresseeParticipantId");

-- AddForeignKey
ALTER TABLE "AgentMemoryEntity" ADD CONSTRAINT "AgentMemoryEntity_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Actor" ADD CONSTRAINT "Actor_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallParticipant" ADD CONSTRAINT "CallParticipant_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallParticipant" ADD CONSTRAINT "CallParticipant_deviceParticipantId_fkey" FOREIGN KEY ("deviceParticipantId") REFERENCES "CallParticipant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallCounterpartContact" ADD CONSTRAINT "CallCounterpartContact_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallLiveItem" ADD CONSTRAINT "CallLiveItem_addresseePersonId_fkey" FOREIGN KEY ("addresseePersonId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallLiveItem" ADD CONSTRAINT "CallLiveItem_addresseeParticipantId_fkey" FOREIGN KEY ("addresseeParticipantId") REFERENCES "CallParticipant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Person" ADD CONSTRAINT "Person_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Person" ADD CONSTRAINT "Person_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Person" ADD CONSTRAINT "Person_mergedIntoId_fkey" FOREIGN KEY ("mergedIntoId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Voiceprint" ADD CONSTRAINT "Voiceprint_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Voiceprint" ADD CONSTRAINT "Voiceprint_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Voiceprint" ADD CONSTRAINT "Voiceprint_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Voiceprint" ADD CONSTRAINT "Voiceprint_voiceMemoId_fkey" FOREIGN KEY ("voiceMemoId") REFERENCES "VoiceMemo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoiceSpeakerClip" ADD CONSTRAINT "VoiceSpeakerClip_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoiceSpeakerClip" ADD CONSTRAINT "VoiceSpeakerClip_callParticipantId_fkey" FOREIGN KEY ("callParticipantId") REFERENCES "CallParticipant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoiceSpeakerClip" ADD CONSTRAINT "VoiceSpeakerClip_memoSpeakerId_fkey" FOREIGN KEY ("memoSpeakerId") REFERENCES "VoiceMemoSpeaker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoiceMemo" ADD CONSTRAINT "VoiceMemo_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoiceMemo" ADD CONSTRAINT "VoiceMemo_fileUploadId_fkey" FOREIGN KEY ("fileUploadId") REFERENCES "fileUploads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoiceMemo" ADD CONSTRAINT "VoiceMemo_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoiceMemo" ADD CONSTRAINT "VoiceMemo_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoiceMemo" ADD CONSTRAINT "VoiceMemo_memberChatMessageId_fkey" FOREIGN KEY ("memberChatMessageId") REFERENCES "MemberChatMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoiceMemo" ADD CONSTRAINT "VoiceMemo_senderMemberId_fkey" FOREIGN KEY ("senderMemberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoiceMemoSpeaker" ADD CONSTRAINT "VoiceMemoSpeaker_memoId_fkey" FOREIGN KEY ("memoId") REFERENCES "VoiceMemo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoiceMemoSpeaker" ADD CONSTRAINT "VoiceMemoSpeaker_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoiceMemoSegment" ADD CONSTRAINT "VoiceMemoSegment_memoId_fkey" FOREIGN KEY ("memoId") REFERENCES "VoiceMemo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoiceMemoSegment" ADD CONSTRAINT "VoiceMemoSegment_speakerId_fkey" FOREIGN KEY ("speakerId") REFERENCES "VoiceMemoSpeaker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationExternalWait" ADD CONSTRAINT "ConversationExternalWait_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationExternalWait" ADD CONSTRAINT "ConversationExternalWait_postId_fkey" FOREIGN KEY ("postId") REFERENCES "ConversationCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationExternalWait" ADD CONSTRAINT "ConversationExternalWait_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonPromise" ADD CONSTRAINT "PersonPromise_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonPromise" ADD CONSTRAINT "PersonPromise_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonPromise" ADD CONSTRAINT "PersonPromise_owedToMemberId_fkey" FOREIGN KEY ("owedToMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonPromise" ADD CONSTRAINT "PersonPromise_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonPromise" ADD CONSTRAINT "PersonPromise_voiceMemoId_fkey" FOREIGN KEY ("voiceMemoId") REFERENCES "VoiceMemo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberPromisePersonCounterpart" ADD CONSTRAINT "MemberPromisePersonCounterpart_promiseId_fkey" FOREIGN KEY ("promiseId") REFERENCES "MemberPromise"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberPromisePersonCounterpart" ADD CONSTRAINT "MemberPromisePersonCounterpart_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonMergeSuggestion" ADD CONSTRAINT "PersonMergeSuggestion_personAId_fkey" FOREIGN KEY ("personAId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonMergeSuggestion" ADD CONSTRAINT "PersonMergeSuggestion_personBId_fkey" FOREIGN KEY ("personBId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- db-object VoiceMemo_message_check sha256:e6368e3d5a1ec7f3394dd186cdf7f5a85e7393d2d354178a77f4bc65e5402de3
ALTER TABLE "VoiceMemo" DROP CONSTRAINT IF EXISTS "VoiceMemo_message_check";
ALTER TABLE "VoiceMemo" ADD CONSTRAINT "VoiceMemo_message_check" CHECK (("commentId" IS NULL) <> ("memberChatMessageId" IS NULL));

-- db-object VoiceSpeakerClip_owner_check sha256:52f86cac99c38d017ac6237dbf7ad275868876bbfca94a8993a5da5cba99fe7b
ALTER TABLE "VoiceSpeakerClip" DROP CONSTRAINT IF EXISTS "VoiceSpeakerClip_owner_check";
ALTER TABLE "VoiceSpeakerClip" ADD CONSTRAINT "VoiceSpeakerClip_owner_check" CHECK (("callParticipantId" IS NULL) <> ("memoSpeakerId" IS NULL));

-- db-object CallParticipant_voice_shape_check sha256:9456dbcac2c4b3c33792b80033cf3e6c824da248166fabd8bc05622729f2d345
ALTER TABLE "CallParticipant" DROP CONSTRAINT IF EXISTS "CallParticipant_voice_shape_check";
ALTER TABLE "CallParticipant" ADD CONSTRAINT "CallParticipant_voice_shape_check" CHECK (("kind" = 'voice') = ("deviceParticipantId" IS NOT NULL) AND ("kind" = 'voice') = ("voiceIndex" IS NOT NULL));

-- db-object Person_member_kind_check sha256:b5643bbef6bc4510319a71bae42b915ac5e897ae0650cb8e111697f761ee2c25
ALTER TABLE "Person" DROP CONSTRAINT IF EXISTS "Person_member_kind_check";
ALTER TABLE "Person" ADD CONSTRAINT "Person_member_kind_check" CHECK ("kind" = 'member' OR "memberId" IS NULL);
