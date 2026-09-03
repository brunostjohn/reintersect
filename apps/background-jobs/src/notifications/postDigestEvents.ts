import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, pipe } from "effect";

interface FilterPostActivityDigestEventsOptions {
  eventIds: string[];
  memberId: string;
  postId: string;
}

interface FilterPostReplyDigestEventsOptions {
  eventIds: string[];
  memberId: string;
}

interface FilterPostSubReplyDigestEventsOptions extends FilterPostReplyDigestEventsOptions {
  repliesToId: string;
}

interface FindUnreadDigestEventsOptions {
  eventIds: string[];
  lastSeenAt: Date | null;
  repliesToId: string | null;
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
        receiveNotifications: true,
      },
    }),
    Option.fromNullable,
  );
  const notificationsMuted = pipe(
    subscriber,
    Option.exists(
      ({ notificationPreference, receiveNotifications }) =>
        notificationPreference === "muted" ||
        (notificationPreference === null && !receiveNotifications),
    ),
  );
  if (notificationsMuted) return [];

  const lastSeenActivityIdOption = pipe(
    subscriber,
    Option.flatMap(({ lastSeenActivityId }) => Option.fromNullable(lastSeenActivityId)),
  );
  const replies = yield* db.teamMessageBoardPostComment.findMany({
    where: { authorId: { not: memberId }, postId, event: { id: { in: eventIds } } },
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
            OR: [
              { notificationsMuted: true },
              { notificationsMuted: null, receiveNotifications: false },
            ],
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

const findUnreadDigestEvents = Effect.fn("PostDigestEvents.findUnread")(function* ({
  eventIds,
  lastSeenAt,
  repliesToId,
}: FindUnreadDigestEventsOptions) {
  const db = yield* PrismaService;

  const events = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      id: { in: eventIds },
      repliesToId,
      createdAt: lastSeenAt ? { gt: lastSeenAt } : undefined,
    },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });

  return events.map(({ id }) => id);
});

export const filterPostReplyDigestEvents = Effect.fn("PostReplyNotification.filterDigestedEvents")(
  function* ({ eventIds, memberId }: FilterPostReplyDigestEventsOptions) {
    const db = yield* PrismaService;

    const subscriber = yield* db.teamMessageBoardPostSubscriber.findFirst({
      where: {
        post: { comments: { some: { id: { in: eventIds } } } },
        receiveNotifications: true,
        teamMember: {
          disabled: false,
          memberId,
          member: { deactivated: false },
        },
      },
      select: { lastSeenReplyTime: true },
    });

    if (!subscriber) return [];

    return yield* findUnreadDigestEvents({
      eventIds,
      lastSeenAt: subscriber.lastSeenReplyTime,
      repliesToId: null,
    });
  },
);

export const filterPostSubReplyDigestEvents = Effect.fn(
  "PostSubReplyNotification.filterDigestedEvents",
)(function* ({ eventIds, memberId, repliesToId }: FilterPostSubReplyDigestEventsOptions) {
  const db = yield* PrismaService;

  const subscriber = yield* db.teamMessageBoardPostCommentThreadSubscriber.findFirst({
    where: {
      commentId: repliesToId,
      receiveNotifications: true,
      teamMember: {
        disabled: false,
        memberId,
        member: { deactivated: false },
      },
    },
    select: { lastSeenSubreplyTime: true },
  });

  if (!subscriber) return [];

  return yield* findUnreadDigestEvents({
    eventIds,
    lastSeenAt: subscriber.lastSeenSubreplyTime,
    repliesToId,
  });
});
