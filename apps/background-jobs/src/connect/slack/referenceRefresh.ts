import type { ConnectOp } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { Array, Clock, Duration, Effect } from "effect";

const SLACK_REFERENCE_REFRESH_WINDOW = Duration.hours(24);

const COALESCING_OPS: ReadonlyArray<ConnectOp> = ["insert", "update", "backfill"];

export interface RefreshSlackReferenceCardsOptions {
  readonly commentId: string | null;
  readonly postId: string;
}

export const refreshSlackReferenceCards = Effect.fn("connect.slack.refreshReferenceCards")(
  function* ({ commentId, postId }: RefreshSlackReferenceCardsOptions) {
    const db = yield* PrismaService;

    const now = yield* Clock.currentTimeMillis;
    const objectKind = commentId === null ? "post" : "reply";
    const sourceRowId = commentId ?? postId;
    const replicas = yield* db.connectReplica.findMany({
      where: {
        state: "live",
        slackTs: { not: null },
        createdAt: { gte: new Date(now - Duration.toMillis(SLACK_REFERENCE_REFRESH_WINDOW)) },
        peer: { kind: "slack", status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] } },
        object: {
          kind: objectKind,
          originRowId: sourceRowId,
          retractedAt: null,
          originPeer: { status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] } },
        },
      },
      select: { peerId: true, object: { select: { connectionId: true, originPeerId: true } } },
    });

    if (!Array.isNonEmptyReadonlyArray(replicas)) return 0;

    const queued = yield* db.connectDelivery.findMany({
      where: {
        sourceRowId,
        objectKind,
        state: "pending",
        attemptStartedAt: null,
        op: { in: [...COALESCING_OPS] },
        targetPeerId: { in: Array.map(replicas, ({ peerId }) => peerId) },
      },
      select: { sourcePeerId: true, targetPeerId: true },
    });
    const due = Array.filter(
      replicas,
      ({ object, peerId }) =>
        !Array.some(
          queued,
          (delivery) =>
            delivery.targetPeerId === peerId && delivery.sourcePeerId === object.originPeerId,
        ),
    );
    const created = yield* db.connectDelivery.createMany({
      data: Array.map(due, ({ object, peerId }) => ({
        connectionId: object.connectionId,
        sourcePeerId: object.originPeerId,
        targetPeerId: peerId,
        objectKind,
        op: "update" as const,
        sourceRowId,
        sourceRootId: postId,
      })),
    });

    yield* Effect.annotateCurrentSpan({
      "connect.slack.reference_refresh.live": replicas.length,
      "connect.slack.reference_refresh.queued": created.count,
    });

    return created.count;
  },
);
