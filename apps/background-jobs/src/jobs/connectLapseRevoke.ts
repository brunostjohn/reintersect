import type { Prisma } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { freezeRoster } from "@reintersect/effect/services/connect";
import { Array, DateTime, Effect, Option } from "effect";
import { retireOriginCallCards } from "#connect/calls/retireCards";
import { finalizeDiscordPeerResources } from "#connect/discord/webhook";
import { cancelPendingDeliveries } from "#connect/lapse";
import { ConnectLapseRevokeDefinition } from "#jobDefinitions/connectLapseRevoke";
import { implementJob } from "#lib/jobs/index";

const LAPSE_REVOKE_BATCH = 500;

const LAPSED_PEER_SELECT = {
  id: true,
  kind: true,
  connectionId: true,
  connection: {
    select: { createdByMember: { select: { id: true, userId: true, organizationId: true } } },
  },
} as const;

type LapsedPeer = Prisma.TeamConnectionPeerGetPayload<{ select: typeof LAPSED_PEER_SELECT }>;

const revokeLapsedPeer = Effect.fn("connect.lapseRevoke.peer")(function* (
  peer: LapsedPeer,
  now: Date,
) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const revoked = yield* db.$transaction(
    Effect.gen(function* () {
      const { count } = yield* db.teamConnectionPeer.updateMany({
        where: { id: peer.id, status: "paused", pausedUntil: { lt: now } },
        data: { status: "revoked", pausedUntil: null, disconnectedAt: now },
      });

      yield* cancelPendingDeliveries({ peerIds: [peer.id], now }).pipe(
        Effect.when(() => count > 0),
      );
      yield* freezeRoster({ peerId: peer.id, at: now }).pipe(Effect.when(() => count > 0));

      return count > 0;
    }),
  );

  yield* Effect.transposeMapOption(Option.fromNullable(peer.connection.createdByMember), (member) =>
    analytics
      .forSubject({ memberId: member.id, userId: member.userId, orgId: member.organizationId })
      .capture("circle_connection_disconnected", {
        $insert_id: `connect-lapse-revoked-${peer.id}`,
        target_connection_id: peer.connectionId,
        by: "host",
        peer_kind: peer.kind,
        reason: "lapse",
      }),
  ).pipe(Effect.when(() => revoked));
  yield* retireOriginCallCards({ connectionId: peer.connectionId, originPeerId: peer.id }).pipe(
    Effect.when(() => revoked && peer.kind === "reintersect"),
  );
  yield* finalizeDiscordPeerResources({ peerId: peer.id }).pipe(
    Effect.when(() => revoked && peer.kind === "discord"),
  );

  return revoked;
});

export const ConnectLapseRevoke = implementJob(ConnectLapseRevokeDefinition, {
  run: Effect.fn("ConnectLapseRevokeJob.run")(function* () {
    const db = yield* PrismaService;

    const now = DateTime.toDateUtc(yield* DateTime.now);
    const lapsed = yield* db.teamConnectionPeer.findMany({
      where: {
        role: "peer",
        status: "paused",
        statusReason: { not: null },
        pausedUntil: { lt: now },
      },
      orderBy: { pausedUntil: "asc" },
      take: LAPSE_REVOKE_BATCH,
      select: LAPSED_PEER_SELECT,
    });
    const outcomes = yield* Effect.forEach(lapsed, (peer) => revokeLapsedPeer(peer, now));
    const revoked = Array.filter(outcomes, Boolean).length;

    yield* Effect.annotateCurrentSpan({ candidates: lapsed.length, revoked });
    yield* Effect.logInfo("Revoked lapsed connect peers", { candidates: lapsed.length, revoked });
  }),
});
