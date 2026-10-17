import type { PrismaClient } from "@reintersect/database/generatedClient";
import { deriveFeedEvents, deriveReplyEvents } from "#events/derive";
import { conversationPairLockMemberId } from "#locking";
import { ensureTeamHeadSql } from "#turnState/circleStatePrisma";
import { ensurePostCountsSql } from "#turnState/prisma";

export const materializePostEvents = async (db: PrismaClient, postId: string): Promise<void> => {
  const comments = await db.teamMessageBoardPostComment.findMany({
    where: { postId },
    select: { id: true, createdAt: true, repliesToId: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const existing = await db.teamMessageBoardPostEvent.findMany({
    where: { rootPostId: postId },
    select: { id: true, sortPath: true, replyId: true },
  });

  const derived = deriveReplyEvents({ rootPostId: postId, comments, existing });
  if (derived.length > 0) {
    await db.teamMessageBoardPostEvent.createMany({ data: derived, skipDuplicates: true });
  }

  await db.$queryRaw(ensurePostCountsSql([postId]));
  await db.$executeRaw`
    UPDATE "TeamMessageBoardPostCounts"
    SET "eventCount" = (
      SELECT count(*)::int FROM "TeamMessageBoardPostEvent" WHERE "rootPostId" = ${postId}
    )
    WHERE "id" = ${postId}`;
};

export const materializeTeamFeedEvents = async (
  db: PrismaClient,
  teamId: string,
): Promise<void> => {
  const posts = await db.teamMessageBoardPost.findMany({
    where: { teamId },
    select: { id: true, createdAt: true, appStreamId: true, promotedAt: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const existing = await db.teamMessageBoardEvent.findMany({
    where: { teamId },
    select: { postId: true },
  });

  const derived = deriveFeedEvents({ teamId, posts, existing });
  if (derived.length > 0) {
    await db.teamMessageBoardEvent.createMany({ data: derived, skipDuplicates: true });
  }

  await db.$queryRaw(ensureTeamHeadSql([teamId]));
  await db.$executeRaw`
    UPDATE "TeamHead"
    SET
      "eventCount" = (
        SELECT count(*)::int FROM "TeamMessageBoardEvent" WHERE "teamId" = ${teamId}
      ),
      "postCount" = (
        SELECT count(*)::int
        FROM "TeamMessageBoardPost"
        WHERE "teamId" = ${teamId} AND ("appStreamId" IS NULL OR "promotedAt" IS NOT NULL)
      ),
      "updatedAt" = (now() AT TIME ZONE 'UTC')
    WHERE "id" = ${teamId}`;
};

export const materializeConversationCounts = async (
  db: PrismaClient,
  conversationId: string,
): Promise<void> => {
  await db.$transaction(async (tx) => {
    const candidate = await tx.memberChatConversation.findUnique({
      where: { id: conversationId },
      select: { fromMemberId: true, toMemberId: true },
    });
    if (candidate === null) return;

    const lockMemberId = conversationPairLockMemberId(candidate.fromMemberId, candidate.toMemberId);
    await tx.$queryRaw`SELECT "id" FROM "member" WHERE "id" = ${lockMemberId} FOR UPDATE`;

    const conversation = await tx.memberChatConversation.findUnique({
      where: { id: conversationId },
      select: { fromMemberId: true, toMemberId: true },
    });
    if (conversation === null) return;

    const messageCount = await tx.memberChatMessage.count({
      where: {
        OR: [
          { fromMemberId: conversation.fromMemberId, toMemberId: conversation.toMemberId },
          { fromMemberId: conversation.toMemberId, toMemberId: conversation.fromMemberId },
        ],
      },
    });

    await tx.memberChatConversation.update({
      where: { id: conversationId },
      data: { messageCount, eventCount: messageCount },
    });
  });
};
