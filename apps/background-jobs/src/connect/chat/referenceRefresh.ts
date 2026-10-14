import type { ConnectObjectKind, ConnectOp } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import {
  CONNECT_CHAT_PEER_KINDS,
  CONNECT_RECEIVING_PEER_STATUSES,
} from "@reintersect/effect/schema";
import { Array, Clock, Duration, Effect } from "effect";

const CHAT_REFERENCE_REFRESH_WINDOW = Duration.hours(24);

const COALESCING_OPS: ReadonlyArray<ConnectOp> = ["insert", "update", "backfill"];

export interface RefreshChatReferenceCardsOptions {
  readonly commentId: string | null;
  readonly postId: string | null;
}

export const refreshChatReferenceCards = Effect.fn("connect.chat.refreshReferenceCards")(
  function* ({ commentId, postId }: RefreshChatReferenceCardsOptions) {
    const db = yield* PrismaService;

    const now = yield* Clock.currentTimeMillis;
    const objectKinds: ReadonlyArray<ConnectObjectKind> =
      commentId === null ? ["post"] : ["reply", "message"];
    const sourceRowId = commentId ?? postId;

    if (sourceRowId === null) return 0;

    const replicas = yield* db.connectReplica.findMany({
      where: {
        state: "live",
        chatMessageId: { not: null },
        createdAt: { gte: new Date(now - Duration.toMillis(CHAT_REFERENCE_REFRESH_WINDOW)) },
        peer: {
          kind: { in: [...CONNECT_CHAT_PEER_KINDS] },
          status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
        },
        object: {
          kind: { in: [...objectKinds] },
          originRowId: sourceRowId,
          retractedAt: null,
          originPeer: { status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] } },
        },
      },
      select: {
        peerId: true,
        object: { select: { kind: true, connectionId: true, originPeerId: true } },
      },
    });

    if (!Array.isNonEmptyReadonlyArray(replicas)) return 0;

    const queued = yield* db.connectDelivery.findMany({
      where: {
        sourceRowId,
        objectKind: { in: [...objectKinds] },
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
        objectKind: object.kind,
        op: "update" as const,
        sourceRowId,
        sourceRootId: postId ?? sourceRowId,
      })),
    });

    yield* Effect.annotateCurrentSpan({
      "connect.chat.reference_refresh.live": replicas.length,
      "connect.chat.reference_refresh.queued": created.count,
    });

    return created.count;
  },
);
