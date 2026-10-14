import type { SurfaceTitle } from "#circleChat/types";
import { PrismaService } from "@reintersect/database/effect";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, HashMap, Option, Order, pipe } from "effect";
import { isChatCapableCircle } from "#circleChat/connected";
import {
  conversationMemberId,
  conversationSurfaceRows,
  isVisibleConversation,
} from "#circleChat/rows";

export const CHAT_CAPABLE_PEER_SELECT = {
  id: true,
  connection: {
    select: {
      peers: {
        select: {
          id: true,
          kind: true,
          status: true,
          chatChannelKind: true,
          organizationId: true,
          role: true,
        },
      },
    },
  },
} satisfies Prisma.TeamConnectionPeerSelect;

const SURFACE_POST_SELECT = {
  id: true,
  teamId: true,
  createdAt: true,
  fromChat: true,
  appStreamId: true,
  promotedAt: true,
  author: { select: { kind: true, memberId: true } },
  team: { select: { kind: true, connectPeer: { select: CHAT_CAPABLE_PEER_SELECT } } },
} satisfies Prisma.TeamMessageBoardPostSelect;

interface SurfaceActor {
  readonly kind: string;
  readonly memberId: string | null;
}

const memberOf = ({ kind, memberId }: SurfaceActor) =>
  Option.filter(Option.fromNullable(memberId), () => kind === "member");

interface BumpLatestStreamEntryIdOptions {
  readonly teamId: string;
  readonly entryId: string;
}

export const bumpLatestStreamEntryId = Effect.fn("circleChat.bumpLatestStreamEntryId")(function* ({
  teamId,
  entryId,
}: BumpLatestStreamEntryIdOptions) {
  const db = yield* PrismaService;

  yield* db.team.updateMany({
    where: {
      id: teamId,
      OR: [{ latestStreamEntryId: null }, { latestStreamEntryId: { lt: entryId } }],
    },
    data: { latestStreamEntryId: entryId },
  });
});

const loadReplyParticipants = Effect.fn("circleChat.loadReplyParticipants")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const replies = yield* db.teamMessageBoardPostComment.groupBy({
    by: ["authorId"],
    where: { postId, internal: false },
    _count: { _all: true },
    _max: { createdAt: true },
  });
  const actors = yield* db.actor.findMany({
    where: { id: { in: Array.map(replies, ({ authorId }) => authorId) } },
    select: { id: true, kind: true, memberId: true },
  });

  const members = HashMap.fromIterable(
    Array.filterMap(actors, (actor) =>
      Option.map(memberOf(actor), (memberId) => [actor.id, memberId] as const),
    ),
  );
  const replyTimes = Array.filterMap(replies, (row) =>
    Option.map(Option.fromNullable(row._max.createdAt), (lastMessageAt) => ({
      row,
      lastMessageAt,
    })),
  );

  return {
    participants: Array.filterMap(replyTimes, ({ row, lastMessageAt }) =>
      Option.map(HashMap.get(members, row.authorId), (memberId) => ({
        memberId,
        messageCount: row._count._all,
        lastMessageAt,
      })),
    ),
    lastReplyAt: Array.match(replyTimes, {
      onEmpty: () => Option.none<Date>(),
      onNonEmpty: (times) =>
        Option.some(
          Array.max(
            Array.map(times, ({ lastMessageAt }) => lastMessageAt),
            Order.Date,
          ),
        ),
    }),
  };
});

export interface WriteConversationSurfaceOptions {
  readonly postId: string;
  readonly title: SurfaceTitle;
  readonly feedEventId: Option.Option<string>;
}

export const writeConversationSurface = Effect.fn("circleChat.writeConversationSurface")(
  function* ({ postId, title, feedEventId }: WriteConversationSurfaceOptions) {
    const db = yield* PrismaService;

    const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
      where: { id: postId },
      select: SURFACE_POST_SELECT,
    });

    if (!isVisibleConversation(post)) return Option.none();

    const replies = yield* loadReplyParticipants(postId);
    const author = Option.map(memberOf(post.author), (memberId) => ({
      memberId,
      messageCount: 1,
      lastMessageAt: post.createdAt,
    }));
    const rows = conversationSurfaceRows({
      post,
      title,
      team: { kind: post.team.kind, chatCapable: isChatCapableCircle(post.team) },
      feedEventId,
      participants: [...Option.toArray(author), ...replies.participants],
      lastReplyAt: replies.lastReplyAt,
    });

    yield* Effect.transposeMapOption(rows, ({ card, members, anchor }) =>
      Effect.gen(function* () {
        yield* db.conversationCard.createMany({ data: [card], skipDuplicates: true });
        yield* db.conversationMember
          .createMany({ data: [...members], skipDuplicates: true })
          .pipe(Effect.when(() => members.length > 0));
        yield* Effect.transposeMapOption(anchor, (entry) =>
          db.circleStreamEntry
            .createMany({ data: [entry], skipDuplicates: true })
            .pipe(
              Effect.andThen(bumpLatestStreamEntryId({ teamId: post.teamId, entryId: entry.id })),
            ),
        );
      }),
    );

    return rows;
  },
);

export const unfileStreamMessages = Effect.fn("circleChat.unfileStreamMessages")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  return yield* db.$executeRaw(Prisma.sql`
    UPDATE "TeamMessageBoardPostComment" AS message
    SET "postId" = NULL,
      "filing" = 'corrected',
      "replyToMessageId" = coalesce(message."replyToMessageId", message."repliesToId"),
      "repliesToId" = NULL,
      "updatedAt" = (now() AT TIME ZONE 'UTC')
    WHERE message."postId" = ${postId}
      AND EXISTS (SELECT 1 FROM "CircleStreamEntry" entry WHERE entry."messageId" = message."id")
  `);
});

interface RecordConversationReplyOptions {
  readonly postId: string;
  readonly teamId: string;
  readonly authorActorId: string;
  readonly createdAt: Date;
}

export const recordConversationReply = Effect.fn("circleChat.recordConversationReply")(function* ({
  postId,
  teamId,
  authorActorId,
  createdAt,
}: RecordConversationReplyOptions) {
  const db = yield* PrismaService;

  const card = yield* db.conversationCard.findUnique({
    where: { id: postId },
    select: { id: true },
  });

  if (card === null) return;

  const author = yield* db.actor.findUnique({
    where: { id: authorActorId },
    select: { kind: true, memberId: true },
  });

  yield* db.conversationCard.updateMany({
    where: { id: postId, lastMessageAt: { lt: createdAt } },
    data: { lastMessageAt: createdAt },
  });
  yield* Effect.transposeMapOption(
    pipe(Option.fromNullable(author), Option.flatMap(memberOf)),
    (memberId) =>
      db.conversationMember.upsert({
        where: { postId_memberId: { postId, memberId } },
        create: {
          id: conversationMemberId(postId, memberId),
          teamId,
          postId,
          memberId,
          participant: true,
          messageCount: 1,
          lastMessageAt: createdAt,
        },
        update: { participant: true, messageCount: { increment: 1 }, lastMessageAt: createdAt },
      }),
  );
});
