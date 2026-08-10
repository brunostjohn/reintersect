import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";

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
