import type { ConnectDelivery, TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type { ConnectApplier, DrainLaneOptions, LaneHaltReason } from "#connect/types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Match, Option } from "effect";
import { renewLaneLease } from "#connect/lease";
import {
  finishRow,
  markRowDead,
  pauseForRateLimit,
  pauseForRetry,
  pausePeer,
} from "#connect/outcomes";
import {
  CONNECT_LANE_BATCH,
  CONNECT_LANE_LEASE,
  CONNECT_LANE_SPACING,
  CONNECT_MAX_ATTEMPTS,
  ConnectAppliers,
  LaneOutcome,
} from "#connect/types";

const currentDate = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis));

const isLaneOpen = (peer: TeamConnectionPeer, now: Date) =>
  peer.status === "active" && (peer.pausedUntil === null || peer.pausedUntil <= now);

const staleAttemptBefore = (now: Date) =>
  new Date(now.getTime() - Duration.toMillis(CONNECT_LANE_LEASE));

const isAttemptInFlight = (delivery: ConnectDelivery, now: Date) =>
  delivery.attemptStartedAt !== null && delivery.attemptStartedAt >= staleAttemptBefore(now);

interface StepRowOptions {
  readonly delivery: ConnectDelivery;
  readonly peers: ReadonlyArray<TeamConnectionPeer>;
  readonly targetPeer: TeamConnectionPeer;
  readonly applier: ConnectApplier;
  readonly owner: string;
}

const stepRow = Effect.fn("connect.lane.step")(function* ({
  delivery,
  peers,
  targetPeer,
  applier,
  owner,
}: StepRowOptions) {
  const db = yield* PrismaService;

  const leaseHeld = yield* renewLaneLease({ peerId: targetPeer.id, owner });
  const now = yield* currentDate;
  const row = { delivery, targetPeer, now };

  if (!leaseHeld) return Option.some<LaneHaltReason>("leaseLost");
  if (isAttemptInFlight(delivery, now)) return Option.some<LaneHaltReason>("attemptInFlight");

  if (delivery.attempts >= CONNECT_MAX_ATTEMPTS) {
    return yield* markRowDead(row, delivery.lastErrorCode ?? "attempts_exhausted");
  }

  const sourcePeer = Array.findFirst(peers, (peer) => peer.id === delivery.sourcePeerId);

  if (Option.isNone(sourcePeer)) {
    return yield* markRowDead(row, "source_peer_missing");
  }

  const claimed = yield* db.connectDelivery.updateMany({
    where: {
      id: delivery.id,
      state: "pending",
      OR: [{ attemptStartedAt: null }, { attemptStartedAt: { lt: staleAttemptBefore(now) } }],
    },
    data: { attemptStartedAt: now, attempts: { increment: 1 } },
  });

  if (claimed.count === 0) return Option.some<LaneHaltReason>("attemptInFlight");

  return yield* applier.apply({ delivery, sourcePeer: sourcePeer.value, targetPeer }).pipe(
    Effect.withSpan("connect.delivery.apply", {
      attributes: {
        deliveryId: delivery.id.toString(),
        op: delivery.op,
        objectKind: delivery.objectKind,
        kind: targetPeer.kind,
        attempts: delivery.attempts + 1,
        lagMs: now.getTime() - delivery.createdAt.getTime(),
      },
    }),
    Effect.matchEffect({
      onSuccess: (outcome) => finishRow(row, outcome),
      onFailure: (error) =>
        Match.valueTags(error, {
          ConnectApplyRateLimitedError: ({ retryAfterMs }) => pauseForRateLimit(row, retryAfterMs),
          ConnectApplyRetryableError: ({ code }) => pauseForRetry(row, code),
          ConnectApplyRowTerminalError: ({ code }) => markRowDead(row, code),
          ConnectApplyPeerTerminalError: ({ code }) => pausePeer(row, code),
        }),
    }),
  );
});

export const drainLane = Effect.fn("connect.lane.drain")(function* ({
  targetPeer,
  owner,
}: DrainLaneOptions) {
  const db = yield* PrismaService;
  const appliers = yield* ConnectAppliers;

  const now = yield* currentDate;

  yield* Effect.annotateCurrentSpan({ peerId: targetPeer.id, peerKind: targetPeer.kind });

  if (!isLaneOpen(targetPeer, now)) {
    return LaneOutcome.halted({ processed: 0, reason: "inactive" });
  }

  const peers = yield* db.teamConnectionPeer.findMany({
    where: { connectionId: targetPeer.connectionId },
  });
  const deliveries = yield* db.connectDelivery.findMany({
    where: { targetPeerId: targetPeer.id, state: "pending" },
    orderBy: { id: "asc" },
    take: CONNECT_LANE_BATCH,
  });
  const applier = appliers[targetPeer.kind];
  const spacing = CONNECT_LANE_SPACING[targetPeer.kind];

  yield* Effect.annotateCurrentSpan({ batchSize: deliveries.length });

  const progress = yield* Effect.iterate(
    { index: 0, halt: Option.none<LaneHaltReason>() },
    {
      while: ({ index, halt }) => Option.isNone(halt) && index < deliveries.length,
      body: ({ index }) =>
        Effect.sleep(spacing).pipe(
          Effect.when(() => index > 0 && !Duration.isZero(spacing)),
          Effect.zipRight(
            stepRow({
              delivery: Array.unsafeGet(deliveries, index),
              peers,
              targetPeer,
              applier,
              owner,
            }),
          ),
          Effect.map((halt) => ({ index: index + 1, halt })),
        ),
    },
  );

  return Option.match(progress.halt, {
    onNone: () => LaneOutcome.drained({ processed: progress.index }),
    onSome: (reason) => LaneOutcome.halted({ processed: progress.index, reason }),
  });
});
