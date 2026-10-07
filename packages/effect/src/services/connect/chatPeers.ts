import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect } from "effect";
import { ConnectAlreadyConnectedError } from "#errors/index";
import {
  CONNECT_CHAT_PEER_KINDS,
  CONNECT_LIVE_PEER_STATUSES,
  CONNECT_PEER_PAUSE,
} from "#schema/connect";

const UNPAUSED_LIVE_PEER = {
  in: [...CONNECT_LIVE_PEER_STATUSES],
  not: "paused",
} satisfies Prisma.EnumConnectPeerStatusFilter;

export const assertNoActiveChatPeer = Effect.fn("connect.chat.assertNoActivePeer")(function* (
  connectionId: string,
) {
  const db = yield* PrismaService;

  const existing = yield* db.teamConnectionPeer.findFirst({
    where: {
      connectionId,
      kind: { in: [...CONNECT_CHAT_PEER_KINDS] },
      status: UNPAUSED_LIVE_PEER,
    },
    select: { id: true },
  });

  if (existing !== null) return yield* new ConnectAlreadyConnectedError();
});

export interface RevokeChatInstallationOptions {
  readonly installationId: string;
  readonly reason: string;
}

export const revokeChatInstallation = Effect.fn("connect.chat.revokeInstallation")(function* ({
  installationId,
  reason,
}: RevokeChatInstallationOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const revokedAt = new Date(now);
  const pausedUntil = new Date(now + Duration.toMillis(CONNECT_PEER_PAUSE));

  yield* Effect.annotateCurrentSpan("connect.chat_installation.id", installationId);

  return yield* db.$transaction(
    Effect.gen(function* () {
      const installation = yield* db.connectChatInstallation.updateMany({
        where: { id: installationId, status: { not: "revoked" } },
        data: { status: "revoked", revokedAt },
      });
      const peers = yield* db.teamConnectionPeer.updateMany({
        where: { chatInstallationId: installationId, status: UNPAUSED_LIVE_PEER },
        data: { status: "paused", statusReason: reason, pausedUntil },
      });

      yield* db.connectChatInstallationSecret.deleteMany({ where: { installationId } });

      return { revoked: installation.count > 0, pausedPeers: peers.count };
    }),
  );
});

export interface PauseChatPeerOptions {
  readonly peerId: string;
  readonly reason: string;
}

export const pauseChatPeer = Effect.fn("connect.chat.pausePeer")(function* ({
  peerId,
  reason,
}: PauseChatPeerOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  yield* Effect.annotateCurrentSpan("connect.peer.id", peerId);

  const { count } = yield* db.teamConnectionPeer.updateMany({
    where: { id: peerId, kind: { in: [...CONNECT_CHAT_PEER_KINDS] }, status: UNPAUSED_LIVE_PEER },
    data: {
      status: "paused",
      statusReason: reason,
      pausedUntil: new Date(now + Duration.toMillis(CONNECT_PEER_PAUSE)),
    },
  });

  return count > 0;
});
