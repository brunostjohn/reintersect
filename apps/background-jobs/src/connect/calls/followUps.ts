import type {
  CallStatus,
  ConnectDelivery,
  TeamConnectionPeer,
} from "@reintersect/database/generatedClient";
import type { CallMirroredCapture, CallMirrorFollowUp } from "#connect/calls/types";
import type { ApplyConnection } from "#connect/reintersect/types";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect, Match, Option } from "effect";
import { SEARCH_SYNC_JOB_OPTIONS, searchSyncDeduplication } from "#exports/searchSync";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { NotificationKeys } from "#notifications/utils";

const connectionCreator = Effect.fn("connect.calls.connectionCreator")(function* (
  connection: ApplyConnection,
) {
  const db = yield* PrismaService;

  const creator = yield* Effect.transposeMapOption(
    Option.fromNullable(connection.createdByMemberId),
    (id) =>
      db.member.findUnique({
        where: { id },
        select: { id: true, userId: true, organizationId: true },
      }),
  );

  return Option.flatMap(creator, Option.fromNullable);
});

export const captureCallMirrored = Effect.fn("connect.calls.captureMirrored")(function* (
  { connection, peerKind, originCallId, targetPeerId }: CallMirroredCapture,
  callStatus: CallStatus,
) {
  const analytics = yield* AnalyticsService;

  const creator = yield* connectionCreator(connection);

  yield* Effect.transposeMapOption(creator, (member) =>
    analytics
      .forSubject({ memberId: member.id, userId: member.userId, orgId: member.organizationId })
      .capture("connect_call_mirrored", {
        $insert_id: `connect-call-mirrored-${originCallId}-${targetPeerId}`,
        target_connection_id: connection.id,
        peer_kind: peerKind,
        call_status: callStatus,
      }),
  );
});

export const captureCallSummaryMirrored = Effect.fn("connect.calls.captureSummaryMirrored")(
  function* (
    { connection, peerKind, originCallId, targetPeerId }: CallMirroredCapture,
    summaryAt: Date,
  ) {
    const analytics = yield* AnalyticsService;

    const creator = yield* connectionCreator(connection);

    yield* Effect.transposeMapOption(creator, (member) =>
      analytics
        .forSubject({ memberId: member.id, userId: member.userId, orgId: member.organizationId })
        .capture("connect_call_summary_mirrored", {
          $insert_id: `connect-call-summary-mirrored-${originCallId}-${targetPeerId}-${summaryAt.getTime()}`,
          target_connection_id: connection.id,
          peer_kind: peerKind,
        }),
    );
  },
);

export interface RunCallFollowUpOptions {
  readonly followUp: CallMirrorFollowUp;
  readonly delivery: ConnectDelivery;
  readonly connection: ApplyConnection;
  readonly targetPeer: TeamConnectionPeer;
}

export const runCallFollowUp = Effect.fn("connect.calls.runFollowUp")(function* ({
  followUp,
  delivery,
  connection,
  targetPeer,
}: RunCallFollowUpOptions) {
  const schedule = yield* BackgroundJobs;

  const deliveryId = delivery.id.toString();
  const tolerate = <A, R>(effect: Effect.Effect<A, AddJobError | GetQueueError, R>) =>
    effect.pipe(
      Effect.asVoid,
      Effect.catchTags({
        AddJobError: (cause) =>
          Effect.logWarning("Failed to schedule a connect call mirror job", { cause, deliveryId }),
        GetQueueError: (cause) =>
          Effect.logWarning("Failed to schedule a connect call mirror job", { cause, deliveryId }),
      }),
    );
  const syncSearch = (mirrorId: string) =>
    tolerate(
      schedule("sync-call-mirror-to-meilisearch", {
        payload: { mirrorId },
        ...SEARCH_SYNC_JOB_OPTIONS,
        deduplication: searchSyncDeduplication(`call-mirror:${mirrorId}`),
      }),
    );

  yield* Match.value(followUp).pipe(
    Match.tagsExhaustive({
      Mirrored: ({ mirrorId, originCallId, callStatus, firstMirror, summaryAt, notifications }) =>
        Effect.gen(function* () {
          const capture = {
            connection,
            peerKind: targetPeer.kind,
            originCallId,
            targetPeerId: targetPeer.id,
          };

          yield* syncSearch(mirrorId).pipe(Effect.when(() => callStatus === "ended"));
          yield* captureCallMirrored(capture, callStatus).pipe(Effect.when(() => firstMirror));
          yield* Effect.transposeMapOption(summaryAt, (at) =>
            captureCallSummaryMirrored(capture, at),
          );
          yield* Effect.forEach(
            notifications,
            (notification) =>
              tolerate(
                schedule("connect-call-mirror-notify", {
                  payload: { mirrorId, notification },
                  idempotencyKey: `connect-call-mirror-${notification}-${mirrorId}-${deliveryId}`,
                }),
              ),
            { discard: true },
          );
        }),
      Removed: ({ mirrorId }) =>
        Effect.zipRight(
          syncSearch(mirrorId),
          tolerate(
            schedule("remove-notifications", {
              payload: { deleteKey: NotificationKeys.callMirror(mirrorId) },
              idempotencyKey: `connect-${deliveryId}`,
            }),
          ).pipe(
            Effect.zipRight(
              tolerate(
                schedule("cancel-activity-requests", {
                  payload: { requestIdentity: `mirror:${mirrorId}:join` },
                  idempotencyKey: `connect-${deliveryId}-mirror-join`,
                  attempts: 3,
                  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
                }),
              ),
            ),
          ),
        ),
    }),
  );
});
