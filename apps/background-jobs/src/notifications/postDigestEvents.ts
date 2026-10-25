import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

interface FilterPostActivityDigestEventsOptions {
  eventIds: string[];
  memberId: string;
  postId: string;
}

export const filterPostActivityDigestEvents = Effect.fn(
  "PostActivityNotification.filterDigestedEvents",
)(function* ({ eventIds, memberId, postId }: FilterPostActivityDigestEventsOptions) {
  const db = yield* PrismaService;

  const teamMember = pipe(
    yield* db.teamMember.findFirst({
      where: {
        disabled: false,
        memberId,
        member: { deactivated: false },
        team: { posts: { some: { id: postId } } },
      },
      select: { id: true },
    }),
    Option.fromNullable,
    Option.getOrUndefined,
  );
  if (!teamMember) return [];

  const subscriber = pipe(
    yield* db.teamMessageBoardPostSubscriber.findFirst({
      where: { postId, teamMemberId: teamMember.id },
      select: {
        lastSeenActivityId: true,
        notificationPreference: true,
      },
    }),
    Option.fromNullable,
  );
  const notificationsMuted = pipe(
    subscriber,
    Option.exists(({ notificationPreference }) => notificationPreference === "muted"),
  );
  if (notificationsMuted) return [];

  const lastSeenActivityIdOption = pipe(
    subscriber,
    Option.flatMap(({ lastSeenActivityId }) => Option.fromNullable(lastSeenActivityId)),
  );
  const replies = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      ...PUBLISHED_COMMENT,
      authorId: { not: memberId },
      postId,
      event: { id: { in: eventIds } },
    },
    select: {
      event: { select: { id: true } },
      repliesToId: true,
    },
    orderBy: { event: { id: "asc" } },
  });
  const unreadEvents = pipe(
    replies,
    Array.filterMap(({ event, repliesToId }) =>
      pipe(
        Option.fromNullable(event),
        Option.filter(({ id }) =>
          pipe(
            lastSeenActivityIdOption,
            Option.match({ onNone: () => true, onSome: (lastSeenId) => id > lastSeenId }),
          ),
        ),
        Option.map(({ id }) => ({ eventId: id, repliesToId })),
      ),
    ),
  );
  const threadRootIds = pipe(
    unreadEvents,
    Array.filterMap(({ repliesToId }) => Option.fromNullable(repliesToId)),
    Array.dedupe,
  );
  const mutedThreadSubscribers =
    threadRootIds.length === 0
      ? []
      : yield* db.teamMessageBoardPostCommentThreadSubscriber.findMany({
          where: {
            commentId: { in: threadRootIds },
            teamMemberId: teamMember.id,
            notificationsMuted: true,
          },
          select: { commentId: true },
        });
  const mutedThreadRootIds = pipe(
    mutedThreadSubscribers,
    Array.map(({ commentId }) => commentId),
    HashSet.fromIterable,
  );

  return pipe(
    unreadEvents,
    Array.filter(({ repliesToId }) =>
      pipe(
        Option.fromNullable(repliesToId),
        Option.match({
          onNone: () => true,
          onSome: (threadRootId) => !HashSet.has(mutedThreadRootIds, threadRootId),
        }),
      ),
    ),
    Array.map(({ eventId }) => eventId),
  );
});
