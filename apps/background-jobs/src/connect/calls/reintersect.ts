import type { CallMirrorNotification, CallMirrorResult } from "#connect/calls/types";
import type { ApplyBase, ApplyContext } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { Array, Clock, Duration, Effect, Match, Option } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { inApplyTransaction } from "#connect/apply";
import { runCallFollowUp } from "#connect/calls/followUps";
import { connectCallMirrorId, mirroredCallEventId } from "#connect/calls/ids";
import { removeMirroredCallEvents } from "#connect/calls/mirrorEvents";
import { buildCallMirrorSnapshot, callMirrorFields } from "#connect/calls/snapshot";
import { loadCallSource } from "#connect/calls/source";
import { CallMirrorFollowUp, CONNECT_CALL_STARTED_WINDOW } from "#connect/calls/types";
import { targetCircle } from "#connect/reintersect/mirror";
import { ensureObject, findObject, mapToTarget } from "#connect/replicas";
import {
  ApplyOutcome,
  CONNECT_PARENT_NOT_SHARED_CODE,
  CONNECT_SLACK_ONLY_CODE,
} from "#connect/types";

const skippedCall = (reason: string): CallMirrorResult => ({
  outcome: ApplyOutcome.skipped({ reason }),
  followUp: Option.none(),
});

const deliveredCall = (followUp: CallMirrorFollowUp): CallMirrorResult => ({
  outcome: ApplyOutcome.delivered(),
  followUp: Option.some(followUp),
});

interface ReplicaKey {
  readonly objectId: string;
  readonly peerId: string;
}

const findCallReplica = Effect.fn("connect.calls.findReplica")(function* (key: ReplicaKey) {
  const db = yield* PrismaService;

  const replica = yield* db.connectReplica.findUnique({
    where: { objectId_peerId: key },
    select: {
      state: true,
      contentHash: true,
      callMirror: { select: { id: true, summaryAt: true } },
    },
  });

  return Option.fromNullable(replica);
});

const upsertCallMirror = Effect.fn("connect.calls.upsertMirror")(function* (context: ApplyContext) {
  const db = yield* PrismaService;
  const writer = yield* CircleTimelineWriter;

  const { delivery, sourcePeer, targetPeer, tx } = context;
  const source = yield* loadCallSource(delivery.sourceRowId);

  if (Option.isNone(source)) return skippedCall("source_missing");

  const call = source.value;
  const conversation = yield* mapToTarget({
    sourceRow: { postId: call.postId },
    targetPeerId: targetPeer.id,
    column: "postId",
  });

  if (Option.isNone(conversation)) return skippedCall(CONNECT_PARENT_NOT_SHARED_CODE);

  const { objectId: conversationObjectId, rowId: postId } = conversation.value;
  const object = yield* ensureObject({
    connectionId: delivery.connectionId,
    originPeerId: sourcePeer.id,
    originRowId: call.id,
    kind: "call",
    rootObjectId: conversationObjectId,
    parentObjectId: conversationObjectId,
  });
  const replica = yield* findCallReplica({ objectId: object.id, peerId: targetPeer.id });

  if (object.retractedAt !== null || Option.exists(replica, ({ state }) => state !== "live")) {
    return skippedCall("retracted");
  }

  const snapshot = yield* buildCallMirrorSnapshot(context, call);
  const previous = Option.flatMap(replica, ({ callMirror }) => Option.fromNullable(callMirror));

  if (
    Option.isSome(previous) &&
    Option.exists(replica, ({ contentHash }) => contentHash === snapshot.hash)
  ) {
    return skippedCall("unchanged");
  }

  const circle = yield* targetCircle(context);
  const mirrorId = connectCallMirrorId({ originCallId: call.id, targetPeerId: targetPeer.id });
  const fields = callMirrorFields(call, context.originOrgName);
  const mirror = {
    ...fields,
    summary: fields.summary ?? Prisma.DbNull,
    postId,
    createdByActorId: snapshot.createdByActorId,
    people: snapshot.people,
  };

  yield* db.connectCallMirror.upsert({
    where: { id: mirrorId },
    create: {
      id: mirrorId,
      originPeerId: sourcePeer.id,
      originCallId: call.id,
      organizationId: circle.orgId,
      teamId: circle.teamId,
      ...mirror,
    },
    update: mirror,
  });

  const inserted = yield* Effect.forEach(snapshot.events, ({ originEventId, ...event }) =>
    writer
      .appendCallEvent({
        tx,
        postId,
        callMirrorId: mirrorId,
        eventId: mirroredCallEventId({ targetPeerId: targetPeer.id, originEventId }),
        createdAt: new Date(decodeUlidTime(originEventId)),
        ...event,
      })
      .pipe(Effect.map(({ created }) => Option.liftPredicate(event.kind, () => created))),
  );

  yield* db.connectReplica.upsert({
    where: { objectId_peerId: { objectId: object.id, peerId: targetPeer.id } },
    create: {
      objectId: object.id,
      peerId: targetPeer.id,
      callMirrorId: mirrorId,
      contentHash: snapshot.hash,
    },
    update: { callMirrorId: mirrorId, contentHash: snapshot.hash },
  });

  const nowMs = yield* Clock.currentTimeMillis;
  const startedRecently =
    call.status === "live" &&
    Option.exists(
      Option.fromNullable(call.startedAt),
      (startedAt) => nowMs - startedAt.getTime() <= Duration.toMillis(CONNECT_CALL_STARTED_WINDOW),
    ) &&
    Array.contains(Array.getSomes(inserted), "callStarted");
  const summaryAppeared =
    fields.summary !== null && !Option.exists(previous, ({ summaryAt }) => summaryAt !== null);
  const due: ReadonlyArray<readonly [CallMirrorNotification, boolean]> = [
    ["started", startedRecently],
    ["summaryReady", summaryAppeared],
  ];
  const notifications = Array.filterMap(due, ([notification, isDue]) =>
    Option.liftPredicate(notification, () => isDue && delivery.op !== "backfill"),
  );

  return deliveredCall(
    CallMirrorFollowUp.Mirrored({
      mirrorId,
      originCallId: call.id,
      callStatus: call.status,
      firstMirror: Option.isNone(replica),
      summaryAt: Option.fromNullable(fields.summaryAt).pipe(
        Option.filter(
          (summaryAt) =>
            !Option.exists(previous, (row) => row.summaryAt?.getTime() === summaryAt.getTime()),
        ),
      ),
      notifications,
    }),
  );
});

const removeCallMirror = Effect.fn("connect.calls.removeMirror")(function* ({
  delivery,
  sourcePeer,
  targetPeer,
}: ApplyContext) {
  const db = yield* PrismaService;

  const object = yield* findObject({
    originPeerId: sourcePeer.id,
    originRowId: delivery.sourceRowId,
  });

  if (Option.isNone(object)) return skippedCall("not_mirrored");

  const now = new Date(yield* Clock.currentTimeMillis);
  const mirrorId = connectCallMirrorId({
    originCallId: delivery.sourceRowId,
    targetPeerId: targetPeer.id,
  });

  yield* db.connectObject.updateMany({
    where: { id: object.value.id, retractedAt: null },
    data: { retractedAt: now },
  });

  yield* removeMirroredCallEvents([mirrorId]);

  const removed = yield* db.connectCallMirror.deleteMany({ where: { id: mirrorId } });

  yield* db.connectReplica.updateMany({
    where: { objectId: object.value.id, peerId: targetPeer.id, state: "live" },
    data: { state: "retracted" },
  });

  if (removed.count === 0) return skippedCall("already_removed");

  return deliveredCall(CallMirrorFollowUp.Removed({ mirrorId }));
});

export const applyCallToReintersect = (context: ApplyContext) =>
  Match.value(context.delivery).pipe(
    Match.when({ objectKind: "callSummary" }, () =>
      Effect.succeed(skippedCall(CONNECT_SLACK_ONLY_CODE)),
    ),
    Match.when({ op: "delete" }, () => removeCallMirror(context)),
    Match.orElse(() => upsertCallMirror(context)),
  );

export const applyCallDelivery = Effect.fn("connect.reintersect.applyCall")(function* (
  base: ApplyBase,
) {
  const { delivery, connection, targetPeer } = base;
  const result = yield* inApplyTransaction({
    deliveryId: delivery.id,
    notPending: ({ outcome }): CallMirrorResult => ({ outcome, followUp: Option.none() }),
    write: (tx) => applyCallToReintersect({ ...base, tx }),
  });

  yield* Effect.transposeMapOption(result.followUp, (followUp) =>
    runCallFollowUp({ followUp, delivery, connection, targetPeer }).pipe(
      Effect.catchTag("PrismaConnectionError", (cause) =>
        Effect.logWarning("Failed to run connect call mirror follow-ups", {
          cause,
          deliveryId: delivery.id.toString(),
        }),
      ),
    ),
  );

  return result.outcome;
});
