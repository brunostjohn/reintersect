import type { Prisma } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import {
  CONNECT_CHAT_PEER_KINDS,
  CONNECT_ENDED_PEER_STATUSES,
  CONNECT_LIVE_PEER_STATUSES,
  CONNECT_PEER_PAUSE,
  CONNECT_RECEIVING_PEER_STATUSES,
} from "@reintersect/effect/schema";
import { Array, DateTime, Effect, Option } from "effect";
import { finalizeDiscordPeerResources } from "#connect/discord/webhook";
import { cancelPendingDeliveries } from "#connect/lapse";
import { ConnectGoneSweepDefinition } from "#jobDefinitions/connectGoneSweep";
import { implementJob } from "#lib/jobs/index";

const BOUND_PEER_STATUSES = Array.filter(
  [...CONNECT_RECEIVING_PEER_STATUSES, ...CONNECT_ENDED_PEER_STATUSES],
  (status) => status !== "gone",
);

interface EndPeersOptions {
  readonly where: Prisma.TeamConnectionPeerWhereInput;
  readonly data: Prisma.TeamConnectionPeerUpdateManyMutationInput;
  readonly now: Date;
}

const endPeers = Effect.fn("connect.goneSweep.endPeers")(function* ({
  where,
  data,
  now,
}: EndPeersOptions) {
  const db = yield* PrismaService;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const peers = yield* db.teamConnectionPeer.findMany({
        where,
        select: { id: true, kind: true },
      });
      const peerIds = Array.map(peers, ({ id }) => id);

      yield* db.teamConnectionPeer.updateMany({ where: { id: { in: peerIds } }, data });

      const cancelled = yield* cancelPendingDeliveries({ peerIds, now });
      const discordPeerIds = Array.filterMap(peers, ({ id, kind }) =>
        Option.liftPredicate(id, () => kind === "discord"),
      );

      return { peers: peerIds.length, cancelled, discordPeerIds };
    }),
  );
});

export const ConnectGoneSweep = implementJob(ConnectGoneSweepDefinition, {
  run: Effect.fn("ConnectGoneSweepJob.run")(function* () {
    const current = yield* DateTime.now;
    const now = DateTime.toDateUtc(current);
    const revokedBefore = DateTime.toDateUtc(
      DateTime.subtractDuration(current, CONNECT_PEER_PAUSE),
    );
    const workspaceGone = yield* endPeers({
      where: {
        kind: "reintersect",
        status: { in: BOUND_PEER_STATUSES },
        teamId: null,
        organizationId: null,
      },
      data: { status: "gone", statusReason: "workspace_deleted", pausedUntil: null },
      now,
    });
    const circleGone = yield* endPeers({
      where: { kind: "reintersect", status: { in: BOUND_PEER_STATUSES }, teamId: null },
      data: { status: "gone", statusReason: "circle_deleted", pausedUntil: null },
      now,
    });
    const hostGone = yield* endPeers({
      where: {
        kind: { in: [...CONNECT_CHAT_PEER_KINDS] },
        status: { in: [...CONNECT_LIVE_PEER_STATUSES] },
        connection: { peers: { some: { role: "host", teamId: null } } },
      },
      data: {
        status: "disconnected",
        statusReason: "disconnected_by_host",
        pausedUntil: null,
        disconnectedAt: now,
        rosterFrozenAt: now,
      },
      now,
    });
    const chatRevoked = yield* endPeers({
      where: {
        kind: { in: [...CONNECT_CHAT_PEER_KINDS] },
        status: { in: [...CONNECT_LIVE_PEER_STATUSES] },
        chatInstallation: { status: "revoked", revokedAt: { lt: revokedBefore } },
      },
      data: { status: "revoked", pausedUntil: null, disconnectedAt: now, rosterFrozenAt: now },
      now,
    });

    yield* Effect.forEach(
      Array.appendAll(hostGone.discordPeerIds, chatRevoked.discordPeerIds),
      (peerId) => finalizeDiscordPeerResources({ peerId }),
      { discard: true },
    );
    yield* Effect.annotateCurrentSpan({
      circleGone: circleGone.peers,
      workspaceGone: workspaceGone.peers,
      hostGone: hostGone.peers,
      chatRevoked: chatRevoked.peers,
    });
    yield* Effect.logInfo("Swept gone and revoked connect peers", {
      circleGone,
      workspaceGone,
      hostGone,
      chatRevoked,
    });
  }),
});
