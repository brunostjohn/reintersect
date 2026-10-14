import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Order } from "effect";
import { holdTeamMembers, teamMembersReadPastEntry } from "#notifications/circleChat/readWatermark";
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
      streamEntry: { select: { id: true, teamId: true } },
    },
  });
  const post = Option.filter(
    Option.fromNullable(comment.post),
    ({ appStreamId, promotedAt }) => appStreamId === null || promotedAt !== null,
  );

  if (Option.isNone(post)) return Option.none();

  const eventId = yield* Option.fromNullable(comment.event?.id);
  const identity = {
    eventId,
    postId: post.value.id,
    teamId: post.value.teamId,
  };

  const recipientIds = yield* getPostUnreadActivityTeamMemberIds({
    actorId,
    mentionedMemberIds,
    postId: identity.postId,
    teamId: identity.teamId,
  });

  if (recipientIds.length === 0) return Option.some(identity);

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* holdTeamMembers(recipientIds);

      const readPast = yield* teamMembersReadPastEntry(comment.streamEntry);
      const teamMemberIds = Array.sort(
        Array.difference(
          recipientIds,
          Array.map(readPast, ({ id }) => id),
        ),
        Order.string,
      );

      if (teamMemberIds.length === 0) return;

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
    }),
  );

  return Option.some(identity);
});
