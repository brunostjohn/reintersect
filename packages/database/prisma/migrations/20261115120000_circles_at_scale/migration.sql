-- Circles at scale: a membership is joined (joinedAt set) or peeking (NULL), carries the member's
-- last visit, and an optional sidebar pin position. The default keeps every existing row joined
-- at ALTER time without a table rewrite; provisioning paths write NULL for post-launch peekers.
ALTER TABLE "TeamMember" ADD COLUMN "joinedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "lastVisitedAt" TIMESTAMP(3),
ADD COLUMN "pinPosition" TEXT;
