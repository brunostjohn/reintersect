import { AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Order, Record } from "effect";

export interface ReplyEvent {
  readonly eventId: string;
  readonly postId: string;
  readonly replyId: string;
}

const othersReplyEvents = Effect.fn("seed.activity.othersReplyEvents")(function* () {
  const db = yield* PrismaService;

  const events = yield* db.teamMessageBoardPostEvent.findMany({
    where: {
      replyId: { not: null },
      rootPost: {
        team: { teamMembers: { some: { memberId: AUSTIN_MEMBER_ID, disabled: false } } },
      },
      reply: { author: { memberId: { notIn: [AUSTIN_MEMBER_ID] } } },
    },
    orderBy: { id: "asc" },
    select: { id: true, rootPostId: true, replyId: true },
  });

  return Array.filterMap(events, ({ id, rootPostId, replyId }) =>
    Option.map(
      Option.fromNullable(replyId),
      (reply): ReplyEvent => ({ eventId: id, postId: rootPostId, replyId: reply }),
    ),
  );
});

export const conversationsWithReplies = Effect.fn("seed.activity.conversations")(function* (
  minimumReplies: number,
) {
  const grouped = Array.groupBy(yield* othersReplyEvents(), ({ postId }) => postId);

  return Array.sort(
    Array.filter(Record.values(grouped), (events) => events.length >= minimumReplies),
    Order.mapInput(Order.string, (events: ReadonlyArray<ReplyEvent>) => events[0]?.postId ?? ""),
  );
});

export const replyAnsweredByAustin = Effect.fn("seed.activity.replyAnsweredByAustin")(function* () {
  const db = yield* PrismaService;

  const replies = yield* db.teamMessageBoardPostEvent.findMany({
    where: {
      replyId: { not: null },
      rootPost: {
        team: { teamMembers: { some: { memberId: AUSTIN_MEMBER_ID, disabled: false } } },
      },
    },
    orderBy: [{ rootPostId: "asc" }, { id: "asc" }],
    select: { rootPostId: true, replyId: true, reply: { select: { author: true } } },
  });
  const answered = Array.filterMap(Array.zip(replies, Array.drop(replies, 1)), ([first, next]) =>
    first.rootPostId === next.rootPostId &&
    first.reply?.author.memberId !== AUSTIN_MEMBER_ID &&
    next.reply?.author.memberId === AUSTIN_MEMBER_ID
      ? Option.fromNullable(first.replyId)
      : Option.none(),
  );

  return Array.head(answered);
});

export const latestDirectMessagesToAustin = Effect.fn("seed.activity.directMessages")(function* (
  count: number,
) {
  const db = yield* PrismaService;

  const messages = yield* db.memberChatMessage.findMany({
    where: { fromMemberId: BRUNO_MEMBER_ID, toMemberId: AUSTIN_MEMBER_ID, kind: "message" },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: count,
    select: { id: true },
  });

  return Array.map(Array.reverse(messages), ({ id }) => id);
});

export const circleWithStatusChanges = Effect.fn("seed.activity.circleWithStatusChanges")(
  function* () {
    const db = yield* PrismaService;

    const change = yield* db.conversationStatusChange.findFirst({
      where: {
        toPhase: { in: ["agreed", "decided", "done"] },
        team: { teamMembers: { some: { memberId: AUSTIN_MEMBER_ID, disabled: false } } },
      },
      orderBy: { createdAt: "desc" },
      select: { teamId: true },
    });

    return Option.fromNullable(change?.teamId);
  },
);

export const circleAustinJoined = Effect.fn("seed.activity.circleAustinJoined")(function* () {
  const db = yield* PrismaService;

  const membership = yield* db.teamMember.findFirst({
    where: { memberId: AUSTIN_MEMBER_ID, disabled: false, team: { kind: "chat" } },
    orderBy: { teamId: "asc" },
    select: { teamId: true },
  });

  return Option.fromNullable(membership?.teamId);
});
