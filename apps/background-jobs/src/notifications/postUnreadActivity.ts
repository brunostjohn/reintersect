import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { getPostUnreadActivityTeamMemberIds } from "#notifications/postUnreadActivityRecipients";

interface MarkPostUnreadActivityOptions {
  actorId: string;
  commentId: string;
  mentionedMemberIds: readonly string[];
}

export const markPostUnreadActivity = Effect.fn("PostUnreadActivity.mark")(function* ({
  actorId,
  commentId,
  mentionedMemberIds,
}: MarkPostUnreadActivityOptions) {
  const db = yield* PrismaService;

  const comment = yield* db.teamMessageBoardPostComment.findFirstOrThrow({
    where: { id: commentId, authorId: actorId },
    select: {
      event: { select: { id: true } },
      post: { select: { id: true, teamId: true } },
    },
  });
  const activityId = comment.event?.id;
  if (activityId === undefined) return;

  const teamMemberIds = yield* getPostUnreadActivityTeamMemberIds({
    actorId,
    mentionedMemberIds,
    postId: comment.post.id,
    teamId: comment.post.teamId,
  });
  if (teamMemberIds.length === 0) return;

  yield* db.teamMessageBoardPostSubscriber.createMany({
    data: teamMemberIds.map((teamMemberId) => ({
      id: createId(),
      postId: comment.post.id,
      teamMemberId,
      notificationPreference: "default" as const,
      receiveNotifications: false,
      hasUnreadActivity: true,
    })),
    skipDuplicates: true,
  });

  yield* db.teamMessageBoardPostSubscriber.updateMany({
    where: {
      postId: comment.post.id,
      teamMemberId: { in: teamMemberIds },
      hasUnreadActivity: false,
      OR: [{ lastSeenActivityId: null }, { lastSeenActivityId: { lt: activityId } }],
    },
    data: { hasUnreadActivity: true },
  });
});
