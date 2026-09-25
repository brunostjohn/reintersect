import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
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
      post: { select: { id: true, teamId: true, appStreamId: true, promotedAt: true } },
    },
  });
  if (comment.post.appStreamId !== null && comment.post.promotedAt === null) {
    return Option.none();
  }

  const eventId = yield* Option.fromNullable(comment.event?.id);
  const identity = {
    eventId,
    postId: comment.post.id,
    teamId: comment.post.teamId,
  };

  const teamMemberIds = yield* getPostUnreadActivityTeamMemberIds({
    actorId,
    mentionedMemberIds,
    postId: identity.postId,
    teamId: identity.teamId,
  });
  if (teamMemberIds.length === 0) return Option.some(identity);

  yield* db.teamMessageBoardPostSubscriber.createMany({
    data: teamMemberIds.map((teamMemberId) => ({
      id: createId(),
      postId: identity.postId,
      teamMemberId,
      notificationPreference: "default" as const,
      hasUnreadActivity: true,
    })),
    skipDuplicates: true,
  });

  yield* db.teamMessageBoardPostSubscriber.updateMany({
    where: {
      postId: identity.postId,
      teamMemberId: { in: teamMemberIds },
      hasUnreadActivity: false,
      OR: [{ lastSeenActivityId: null }, { lastSeenActivityId: { lt: identity.eventId } }],
    },
    data: { hasUnreadActivity: true },
  });

  return Option.some(identity);
});
