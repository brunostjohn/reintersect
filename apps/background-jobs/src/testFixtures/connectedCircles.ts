import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";

export interface ConnectedCircleFixture {
  readonly connectionId: string;
  readonly hostPeerId: string;
  readonly slackPeerId: string;
}

export const seedConnectedCircle = Effect.fn("test.seedConnectedCircle")(function* (
  teamId: string,
) {
  const db = yield* PrismaService;

  const connection = yield* db.teamConnection.create({ data: { status: "active" } });
  const host = yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "host",
      status: "active",
      teamId,
      displayName: "Host",
    },
  });
  const slack = yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "slack",
      role: "peer",
      status: "active",
      chatChannelId: "C_WHY",
      displayName: "#why",
    },
  });

  yield* db.teamConnection.update({
    where: { id: connection.id },
    data: { hostPeerId: host.id },
  });

  return {
    connectionId: connection.id,
    hostPeerId: host.id,
    slackPeerId: slack.id,
  } satisfies ConnectedCircleFixture;
});

export interface MirrorToSlackOptions {
  readonly circle: ConnectedCircleFixture;
  readonly commentId?: string;
  readonly postId: string;
  readonly postedAt: Date;
  readonly retracted?: boolean;
}

export const mirrorToSlack = Effect.fn("test.mirrorToSlack")(function* ({
  circle,
  commentId,
  postId,
  postedAt,
  retracted = false,
}: MirrorToSlackOptions) {
  const db = yield* PrismaService;

  const originRowId = commentId ?? postId;
  const hostRow = commentId === undefined ? { postId } : { commentId };

  yield* db.connectObject.create({
    data: {
      connectionId: circle.connectionId,
      originPeerId: circle.hostPeerId,
      kind: commentId === undefined ? "post" : "reply",
      originRowId,
      retractedAt: retracted ? postedAt : null,
      replicas: {
        create: [
          { peerId: circle.hostPeerId, ...hostRow },
          {
            peerId: circle.slackPeerId,
            chatMessageId: `${Math.floor(postedAt.getTime() / 1000)}.${originRowId}`,
            createdAt: postedAt,
          },
        ],
      },
    },
  });
});

export const settleDeliveries = Effect.flatMap(PrismaService, (db) =>
  db.connectDelivery.updateMany({ where: { state: "pending" }, data: { state: "delivered" } }),
);
