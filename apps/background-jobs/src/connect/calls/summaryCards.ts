import type { ConnectOp } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  CONNECT_CHAT_PEER_KINDS,
  CONNECT_RECEIVING_PEER_STATUSES,
} from "@reintersect/effect/schema";
import { wakeConnectDrain } from "@reintersect/effect/services/connect";
import { Array, Effect, Option } from "effect";
import { callSummaryOriginRowId } from "#connect/calls/ids";

const COALESCING_OPS: ReadonlyArray<ConnectOp> = ["insert", "update", "backfill"];

export interface RefreshCallSummaryCardsOptions {
  readonly callId: string;
  readonly postId: string;
}

const refreshCallMirrors = Effect.fn("connect.calls.refreshMirrors")(function* ({
  callId,
  postId,
}: RefreshCallSummaryCardsOptions) {
  const db = yield* PrismaService;

  const call = yield* db.call.findUnique({ where: { id: callId }, select: { teamId: true } });
  const teamId = Option.fromNullable(call?.teamId);

  yield* Effect.transposeMapOption(teamId, (team) =>
    db.$executeRaw(
      Prisma.sql`SELECT connect_enqueue_coalesced(${team}, 'call'::"ConnectObjectKind", ${callId}, ${postId}, 'reintersect'::"ConnectPeerKind")`,
    ),
  );
  yield* Effect.when(Effect.forkDaemon(wakeConnectDrain), () => Option.isSome(teamId));
});

export const refreshCallSummaryCards = Effect.fn("connect.calls.refreshSummaryCards")(function* ({
  callId,
  postId,
}: RefreshCallSummaryCardsOptions) {
  const db = yield* PrismaService;

  yield* refreshCallMirrors({ callId, postId });

  const receiving = { in: [...CONNECT_RECEIVING_PEER_STATUSES] };
  const replicas = yield* db.connectReplica.findMany({
    where: {
      state: "live",
      peer: { kind: { in: [...CONNECT_CHAT_PEER_KINDS] }, status: receiving },
      object: {
        kind: "callSummary",
        originRowId: callSummaryOriginRowId(callId),
        retractedAt: null,
        originPeer: { status: receiving },
      },
    },
    select: { peerId: true, object: { select: { connectionId: true, originPeerId: true } } },
  });

  if (!Array.isNonEmptyReadonlyArray(replicas)) return 0;

  const queued = yield* db.connectDelivery.findMany({
    where: {
      sourceRowId: callId,
      objectKind: "callSummary",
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
      objectKind: "callSummary" as const,
      op: "update" as const,
      sourceRowId: callId,
      sourceRootId: postId,
    })),
  });

  yield* Effect.annotateCurrentSpan({
    "connect.calls.summary_cards.live": replicas.length,
    "connect.calls.summary_cards.queued": created.count,
  });
  yield* Effect.when(Effect.forkDaemon(wakeConnectDrain), () => created.count > 0);

  return created.count;
});
