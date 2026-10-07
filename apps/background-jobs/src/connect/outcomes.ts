import type { ConnectObjectKind } from "@reintersect/database/generatedClient";
import type { LaneHaltReason, LaneRow } from "#connect/types";
import { PrismaService } from "@reintersect/database";
import { CONNECT_PEER_PAUSE, isConnectChatProvider } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Duration, Effect, Metric, MetricBoundaries, Option, Random } from "effect";
import { clamp } from "effect/Number";
import {
  ApplyOutcome,
  CONNECT_LANE_LEASE,
  CONNECT_MAX_ATTEMPTS,
  CONNECT_RATE_LIMIT_MAX,
  CONNECT_RATE_LIMIT_MIN,
  CONNECT_RETRY_BASE,
  CONNECT_RETRY_CAP,
} from "#connect/types";

const deliveryLag = Metric.histogram(
  "connect_delivery_lag_ms",
  MetricBoundaries.exponential({ start: 50, factor: 2, count: 20 }),
);

const deliveryDead = Metric.counter("connect_delivery_dead_total", { incremental: true });

const CONTINUE = Option.none<LaneHaltReason>();

const pauseUntil = (now: Date, pause: Duration.Duration) =>
  new Date(now.getTime() + Duration.toMillis(pause));

const CARD_OBJECT_KINDS: ReadonlySet<ConnectObjectKind> = new Set([
  "call",
  "callSummary",
  "decision",
]);

const mayHavePosted = ({ delivery, targetPeer }: LaneRow) =>
  isConnectChatProvider(targetPeer.kind) &&
  delivery.op !== "delete" &&
  delivery.objectKind !== "reaction" &&
  (delivery.op === "insert" || CARD_OBJECT_KINDS.has(delivery.objectKind));

export const finishRow = Effect.fn("connect.delivery.finish")(function* (
  { delivery, targetPeer, now }: LaneRow,
  outcome: ApplyOutcome,
) {
  const db = yield* PrismaService;

  yield* db.connectDelivery.updateMany({
    where: { id: delivery.id, state: "pending" },
    data: {
      state: outcome._tag,
      finishedAt: now,
      lastErrorCode: ApplyOutcome.$match(outcome, {
        delivered: () => null,
        skipped: ({ reason }) => reason,
      }),
    },
  });
  yield* Metric.update(
    Metric.tagged(deliveryLag, "kind", targetPeer.kind),
    now.getTime() - delivery.createdAt.getTime(),
  );

  return CONTINUE;
});

export const markRowDead = Effect.fn("connect.delivery.dead")(function* (
  { delivery, targetPeer, now }: LaneRow,
  code: string,
) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const { count } = yield* db.connectDelivery.updateMany({
    where: { id: delivery.id, state: "pending" },
    data: { state: "dead", finishedAt: now, lastErrorCode: code },
  });

  if (count === 0) {
    return CONTINUE;
  }

  const connection = yield* db.teamConnection.findUniqueOrThrow({
    where: { id: delivery.connectionId },
    select: { createdByMember: { select: { id: true, userId: true, organizationId: true } } },
  });

  yield* Metric.increment(Metric.tagged(deliveryDead, "kind", targetPeer.kind));
  yield* Effect.logWarning("connect delivery dead", {
    deliveryId: delivery.id.toString(),
    peerId: targetPeer.id,
    code,
  });
  yield* Effect.transposeMapOption(Option.fromNullable(connection.createdByMember), (member) =>
    analytics
      .forSubject({ memberId: member.id, userId: member.userId, orgId: member.organizationId })
      .capture("connect_delivery_dead_lettered", {
        $insert_id: `connect-delivery-dead-${delivery.id}`,
        target_connection_id: delivery.connectionId,
        peer_kind: targetPeer.kind,
        reason: code,
      }),
  );

  return CONTINUE;
});

export const pauseForRateLimit = Effect.fn("connect.delivery.rateLimited")(function* (
  { delivery, targetPeer, now }: LaneRow,
  retryAfterMs: number,
) {
  const db = yield* PrismaService;

  const pauseMs = clamp(retryAfterMs, {
    minimum: Duration.toMillis(CONNECT_RATE_LIMIT_MIN),
    maximum: Duration.toMillis(CONNECT_RATE_LIMIT_MAX),
  });

  yield* db.$transaction(
    Effect.all([
      db.connectDelivery.updateMany({
        where: { id: delivery.id, state: "pending" },
        data: { attempts: delivery.attempts, attemptStartedAt: null },
      }),
      db.teamConnectionPeer.updateMany({
        where: { id: targetPeer.id, status: "active" },
        data: { pausedUntil: pauseUntil(now, Duration.millis(pauseMs)) },
      }),
    ]),
  );

  return Option.some<LaneHaltReason>("rateLimited");
});

export const pauseForRetry = Effect.fn("connect.delivery.retryable")(function* (
  row: LaneRow,
  code: string,
) {
  const db = yield* PrismaService;

  const { delivery, targetPeer, now } = row;
  const attempts = delivery.attempts + 1;

  if (attempts >= CONNECT_MAX_ATTEMPTS) {
    return yield* markRowDead(row, code);
  }

  const jitter = yield* Random.nextRange(0.8, 1.2);
  const backoffMs =
    Math.min(
      Duration.toMillis(CONNECT_RETRY_CAP),
      2 ** attempts * Duration.toMillis(CONNECT_RETRY_BASE),
    ) * jitter;
  const keepAttempt = mayHavePosted(row);
  const pauseMs = keepAttempt
    ? Math.max(backoffMs, Duration.toMillis(CONNECT_LANE_LEASE))
    : backoffMs;

  yield* db.$transaction(
    Effect.all([
      db.connectDelivery.updateMany({
        where: { id: delivery.id, state: "pending" },
        data: { lastErrorCode: code, attemptStartedAt: keepAttempt ? now : null },
      }),
      db.teamConnectionPeer.updateMany({
        where: { id: targetPeer.id, status: "active" },
        data: { pausedUntil: pauseUntil(now, Duration.millis(pauseMs)) },
      }),
    ]),
  );

  return Option.some<LaneHaltReason>("retryable");
});

export const pausePeer = Effect.fn("connect.delivery.peerTerminal")(function* (
  { delivery, targetPeer, now }: LaneRow,
  code: string,
) {
  const db = yield* PrismaService;

  const [, paused] = yield* db.$transaction(
    Effect.all([
      db.connectDelivery.updateMany({
        where: { id: delivery.id, state: "pending" },
        data: { lastErrorCode: code, attemptStartedAt: null },
      }),
      db.teamConnectionPeer.updateMany({
        where: { id: targetPeer.id, status: "active" },
        data: {
          status: "paused",
          statusReason: code,
          pausedUntil: pauseUntil(now, CONNECT_PEER_PAUSE),
        },
      }),
    ]),
  );

  yield* Effect.when(
    Effect.logWarning("connect peer paused", { peerId: targetPeer.id, code }),
    () => paused.count > 0,
  );

  return Option.some<LaneHaltReason>("peerTerminal");
});
