import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { Array, Effect, Option, Order } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { CONNECT_SHARED_REPLY_WHERE, connectReaderStart } from "#services/connectedCircles";

const LIVE = { in: [...CONNECT_RECEIVING_PEER_STATUSES] };

export const structuringInputWhere = Effect.fn("circleChat.load.structuringInputWhere")(function* (
  teamId: string,
) {
  const db = yield* PrismaService;

  const partners = yield* db.teamConnectionPeer.findMany({
    where: {
      kind: "reintersect",
      status: LIVE,
      OR: [{ teamId: null }, { teamId: { not: teamId } }],
      connection: { peers: { some: { teamId, status: LIVE } } },
    },
    select: { id: true, joinedAt: true, createdAt: true },
  });
  const starts = Array.map(partners, connectReaderStart);

  if (!Array.isNonEmptyReadonlyArray(starts)) return PUBLISHED_COMMENT;

  const crossable: Prisma.TeamMessageBoardPostCommentWhereInput = {
    AND: [
      PUBLISHED_COMMENT,
      CONNECT_SHARED_REPLY_WHERE,
      {
        OR: [
          { createdAt: { gte: Array.max(starts, Order.Date) } },
          {
            connectReplica: {
              object: {
                replicas: {
                  some: { peerId: { in: Array.map(partners, ({ id }) => id) }, state: "live" },
                },
              },
            },
          },
        ],
      },
    ],
  };

  return crossable;
});

export const postInputWhere = Effect.fn("circleChat.load.postInputWhere")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUnique({
    where: { id: postId },
    select: { teamId: true },
  });

  return yield* Option.match(Option.fromNullable(post), {
    onNone: () => Effect.succeed(PUBLISHED_COMMENT),
    onSome: ({ teamId }) => structuringInputWhere(teamId),
  });
});
