import { PrismaService } from "@reintersect/database";
import { CONNECT_PEER_PAUSE } from "@reintersect/effect/schema";
import { DateTime, Effect } from "effect";

export const SUBSCRIPTION_LAPSED_REASON = "subscription_lapsed";

export const HOST_SUBSCRIPTION_LAPSED_REASON = "host_subscription_lapsed";

export interface CancelPendingDeliveriesOptions {
  readonly peerIds: ReadonlyArray<string>;
  readonly now: Date;
}

export const cancelPendingDeliveries = Effect.fn("connect.cancelPendingDeliveries")(function* ({
  peerIds,
  now,
}: CancelPendingDeliveriesOptions) {
  const db = yield* PrismaService;

  const { count } = yield* db.connectDelivery.updateMany({
    where: { targetPeerId: { in: [...peerIds] }, state: "pending" },
    data: { state: "cancelled", finishedAt: now, attemptStartedAt: null },
  });

  return count;
});

const hostedBy = (organizationId: string) => ({
  connection: { peers: { some: { role: "host" as const, organizationId } } },
});

export const pauseConnectionsForOrganization = Effect.fn("connect.pauseConnectionsForOrganization")(
  function* (organizationId: string) {
    const db = yield* PrismaService;

    const now = yield* DateTime.now;
    const pausedUntil = DateTime.toDateUtc(DateTime.addDuration(now, CONNECT_PEER_PAUSE));
    const [own, hosted] = yield* db.$transaction(
      Effect.all([
        db.teamConnectionPeer.updateMany({
          where: { organizationId, status: "active" },
          data: { status: "paused", statusReason: SUBSCRIPTION_LAPSED_REASON, pausedUntil },
        }),
        db.teamConnectionPeer.updateMany({
          where: { ...hostedBy(organizationId), role: "peer", status: "active" },
          data: { status: "paused", statusReason: HOST_SUBSCRIPTION_LAPSED_REASON, pausedUntil },
        }),
      ]),
    );

    yield* Effect.annotateCurrentSpan({ organizationId, paused: own.count, hosted: hosted.count });
    yield* Effect.logInfo("Paused connections for a lapsed workspace", {
      organizationId,
      paused: own.count,
      hosted: hosted.count,
    });

    return { paused: own.count, hosted: hosted.count };
  },
);

export const resumeConnectionsForOrganization = Effect.fn(
  "connect.resumeConnectionsForOrganization",
)(function* (organizationId: string) {
  const db = yield* PrismaService;

  const resumed = { status: "active" as const, statusReason: null, pausedUntil: null };
  const [own, hosted] = yield* db.$transaction(
    Effect.all([
      db.teamConnectionPeer.updateMany({
        where: { organizationId, status: "paused", statusReason: SUBSCRIPTION_LAPSED_REASON },
        data: resumed,
      }),
      db.teamConnectionPeer.updateMany({
        where: {
          ...hostedBy(organizationId),
          status: "paused",
          statusReason: HOST_SUBSCRIPTION_LAPSED_REASON,
        },
        data: resumed,
      }),
    ]),
  );

  yield* Effect.annotateCurrentSpan({ organizationId, resumed: own.count, hosted: hosted.count });
  yield* Effect.logInfo("Resumed connections for a resubscribed workspace", {
    organizationId,
    resumed: own.count,
    hosted: hosted.count,
  });

  return { resumed: own.count, hosted: hosted.count };
});
