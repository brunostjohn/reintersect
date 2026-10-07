import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";

const discordConnection = Effect.fn("test.discordConnection")(function* (teamId: string) {
  const db = yield* PrismaService;

  const existing = yield* db.teamConnectionPeer
    .findUnique({
      where: { teamId },
      select: {
        connectionId: true,
        connection: { select: { peers: { where: { kind: "discord" }, select: { id: true } } } },
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isSome(existing)) {
    const { connectionId, connection } = existing.value;
    const discordPeer = yield* Option.match(Array.head(connection.peers), {
      onSome: Effect.succeed,
      onNone: () =>
        db.teamConnectionPeer.create({
          data: {
            connectionId,
            kind: "discord",
            role: "peer",
            status: "active",
            displayName: "Acme",
          },
          select: { id: true },
        }),
    });

    return { connectionId, discordPeerId: discordPeer.id };
  }

  const connectionId = `${teamId}-discord-connection`;
  const hostPeerId = `${teamId}-host`;
  const discordPeerId = `${teamId}-discord`;

  yield* db.teamConnection.create({
    data: {
      id: connectionId,
      status: "active",
      hostPeerId,
      createdByMemberId: BRUNO_MEMBER_ID,
      secret: { create: { linkNonce: `${teamId}-nonce` } },
    },
  });
  yield* db.teamConnectionPeer.createMany({
    data: [
      {
        id: hostPeerId,
        connectionId,
        kind: "reintersect",
        role: "host",
        status: "active",
        teamId,
        displayName: "Reintersect",
      },
      {
        id: discordPeerId,
        connectionId,
        kind: "discord",
        role: "peer",
        status: "active",
        displayName: "Acme",
      },
    ],
  });

  return { connectionId, discordPeerId };
});

export interface MarkDiscordOriginOptions {
  readonly key: string;
  readonly teamId: string;
  readonly postId?: string;
  readonly commentId?: string;
}

export const markDiscordOrigin = Effect.fn("test.markDiscordOrigin")(function* ({
  key,
  teamId,
  postId,
  commentId,
}: MarkDiscordOriginOptions) {
  const db = yield* PrismaService;

  const { connectionId, discordPeerId } = yield* discordConnection(teamId);
  const hostPeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
    where: { teamId },
    select: { id: true },
  });

  yield* db.connectObject.create({
    data: {
      connectionId,
      originPeerId: discordPeerId,
      originRowId: `${key}-message`,
      kind: commentId === undefined ? "post" : "reply",
      replicas: { create: { peerId: hostPeer.id, postId, commentId } },
    },
  });
});
