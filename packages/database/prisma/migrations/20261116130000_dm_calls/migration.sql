-- 1:1 calls: a call belongs to a circle conversation (teamId + postId) or to a DM pair
-- (dmMemberAId < dmMemberBId), never both. ringOutcome records how a DM ring resolved.
CREATE TYPE "CallRingOutcome" AS ENUM ('answered', 'declined', 'missed');

ALTER TABLE "Call" ALTER COLUMN "teamId" DROP NOT NULL,
ALTER COLUMN "postId" DROP NOT NULL,
ADD COLUMN "dmMemberAId" TEXT,
ADD COLUMN "dmMemberBId" TEXT,
ADD COLUMN "ringOutcome" "CallRingOutcome";

CREATE INDEX "Call_dmMemberAId_dmMemberBId_createdAt_idx" ON "Call"("dmMemberAId", "dmMemberBId", "createdAt" DESC);

CREATE INDEX "Call_dmMemberBId_status_idx" ON "Call"("dmMemberBId", "status");

ALTER TABLE "Call" ADD CONSTRAINT "Call_dmMemberAId_fkey" FOREIGN KEY ("dmMemberAId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Call" ADD CONSTRAINT "Call_dmMemberBId_fkey" FOREIGN KEY ("dmMemberBId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- db-object Call_scope_check sha256:d2beb2af085c4c90a4f19a62ac871b41ec7144692dd3b49365d2d2a76e2f47e1
ALTER TABLE "Call" DROP CONSTRAINT IF EXISTS "Call_scope_check";
ALTER TABLE "Call" ADD CONSTRAINT "Call_scope_check" CHECK (("teamId" IS NOT NULL AND "postId" IS NOT NULL AND "dmMemberAId" IS NULL AND "dmMemberBId" IS NULL AND "ringOutcome" IS NULL)
    OR ("teamId" IS NULL AND "postId" IS NULL AND "dmMemberAId" IS NOT NULL AND "dmMemberBId" IS NOT NULL AND "dmMemberAId" COLLATE "C" < "dmMemberBId" COLLATE "C"));

-- AddForeignKey
ALTER TABLE "MemberChatMessage" ADD CONSTRAINT "MemberChatMessage_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE SET NULL ON UPDATE CASCADE;
