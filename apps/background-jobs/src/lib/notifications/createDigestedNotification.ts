import type { LayersProvidedByMainLive } from "#layers";
import type { CreateDigestedNotificationJobOptions, CreateNotificationContext } from "./types";
import { RedisClientService } from "@reintersect/effect/services";
import { captureException } from "@sentry/bun";
import { Effect, Schema } from "effect";
import {
  coordinateDigestEvent,
  digestArrayKey,
  digestClaimKey,
  makeDigestScope,
  redisPipelineResultError,
} from "./digestCoordinator";
import { tryPipeline } from "./redis";
import { createNotifications, DigestPayloadSchema, runNotificationFollowUp } from "./util";

const readDigestEventIds = Effect.fn("notifications.readDigestEventIds")(function* (
  scope: ReturnType<typeof makeDigestScope>,
  memberId: string,
) {
  const redis = yield* RedisClientService;
  const pipeline = redis.getConnection.pipeline();
  pipeline.lrange(digestArrayKey(scope, memberId), 0, -1);

  const results = yield* tryPipeline(async () => await pipeline.exec(), pipeline);
  if (!results || results.length !== 1) {
    return yield* redisPipelineResultError("Redis returned an invalid digest events result");
  }

  const [commandError, eventIds] = results[0] ?? [];
  if (commandError) {
    captureException(commandError);
    return yield* redisPipelineResultError("Failed to read digest events", commandError);
  }
  return yield* Schema.decodeUnknown(Schema.mutable(Schema.Array(Schema.String)))(eventIds).pipe(
    Effect.mapError(() => redisPipelineResultError("Redis returned invalid digest event IDs")),
  );
});

const deleteDigestState = Effect.fn("notifications.deleteDigestState")(function* (
  scope: ReturnType<typeof makeDigestScope>,
  memberId: string,
) {
  const redis = yield* RedisClientService;
  const pipeline = redis.getConnection.pipeline();
  pipeline.del(digestArrayKey(scope, memberId));
  pipeline.del(digestClaimKey(scope, memberId));

  const results = yield* tryPipeline(async () => await pipeline.exec(), pipeline);
  if (!results || results.length !== 2) {
    return yield* redisPipelineResultError("Redis returned an invalid digest cleanup result");
  }

  const failedResult = results.find(([commandError]) => commandError !== null);
  if (failedResult) {
    const [commandError] = failedResult;
    captureException(commandError);
    return yield* redisPipelineResultError("Failed to delete digest state", commandError);
  }
});

export const createDigestedNotification = <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  MembersErrors,
  MembersDependencies extends LayersProvidedByMainLive,
  CreateFirstErrors,
  CreateFirstDependencies extends LayersProvidedByMainLive,
  CreateDigestedErrors,
  CreateDigestedDependencies extends LayersProvidedByMainLive,
  ExtractGroupIdErrors,
  ExtractGroupIdDependencies extends LayersProvidedByMainLive,
  ExtractIdErrors,
  ExtractIdDependencies extends LayersProvidedByMainLive,
  AfterCreateDependencies = never,
>({
  id,
  payload: payloadSchema,
  membersToNotify,
  digest,
  afterCreate,
  createFirst,
  createDigested,
  extractGroupId,
  extractId,
  filterDigestedEvents,
  filterAlertRecipients,
}: CreateDigestedNotificationJobOptions<
  Id,
  Fields,
  MembersErrors,
  MembersDependencies,
  CreateFirstErrors,
  CreateFirstDependencies,
  CreateDigestedErrors,
  CreateDigestedDependencies,
  ExtractGroupIdErrors,
  ExtractGroupIdDependencies,
  ExtractIdErrors,
  ExtractIdDependencies,
  AfterCreateDependencies
>) =>
  ({
    id,
    payload: payloadSchema,
    isDigested: true,
    first: {
      isJob: (jobId: string) => jobId.startsWith(id) && !jobId.startsWith(`${id}-digested`),
      parsePayload: (payloadUnknown: unknown) =>
        Schema.decodeUnknown(payloadSchema)(payloadUnknown).pipe(
          Effect.withSpan(`notifications.${id}.parsePayload`),
        ),
      run: Effect.fn(`notifications.${id}.first.run`)(function* (
        payload: Schema.Schema.Type<Schema.Struct<Fields>>,
        context: CreateNotificationContext,
      ) {
        const members = yield* membersToNotify(payload, context);
        const groupId = yield* extractGroupId(payload);
        const eventId = yield* extractId(payload);

        const scope = makeDigestScope(id, groupId);
        const { createdRows, membersStartingDigest, membersJoiningDigest } =
          yield* coordinateDigestEvent({
            memberIds: members,
            scope,
            eventId,
            digest,
            payload,
            createFirst: createFirst(payload),
          });

        yield* Effect.log(
          {
            members,
            groupId,
            eventId,
            scope,
            membersStartingDigest,
            membersJoiningDigest,
          },
          "First notification",
        );
        yield* runNotificationFollowUp({
          afterCreate,
          context: [eventId],
          notificationType: id,
          payload,
          rows: createdRows,
        });
      }),
    },

    digested: {
      id: `${id}-digested`,
      payload: DigestPayloadSchema,
      isDigested: true,
      isJob: (jobId: string) => jobId.startsWith(`${id}-digested`),
      parsePayload: (payloadUnknown: unknown) =>
        Schema.decodeUnknown(DigestPayloadSchema)(payloadUnknown).pipe(
          Effect.withSpan(`notifications.${id}.parsePayload`),
        ),
      run: Effect.fn(`notifications.${id}.digested.run`)(function* ({
        memberId,
        groupId,
        payload,
      }: Schema.Schema.Type<typeof DigestPayloadSchema>) {
        const scope = makeDigestScope(id, groupId);

        yield* Effect.log({ memberId, scope }, "Digested notification");

        const pendingEventIds = yield* readDigestEventIds(scope, memberId);
        const eventIds =
          pendingEventIds.length === 0 || !filterDigestedEvents
            ? pendingEventIds
            : yield* filterDigestedEvents(memberId, payload, pendingEventIds);
        yield* Effect.log({ eventIds, pendingEventIds }, "Digested notification events");

        if (eventIds.length === 0) {
          yield* Effect.annotateCurrentSpan({
            skipped: true,
            skippedReason: "Empty Digest Events List",
          });
          yield* deleteDigestState(scope, memberId);
          return;
        }

        const notification = yield* createDigested(payload, eventIds);
        if (!notification) {
          yield* Effect.annotateCurrentSpan({
            skipped: true,
            skippedReason: "Digest events no longer exist",
          });
          yield* deleteDigestState(scope, memberId);
          return;
        }

        const alertMemberIds = filterAlertRecipients
          ? yield* filterAlertRecipients([memberId], payload, eventIds)
          : [memberId];

        const created = yield* createNotifications(
          [memberId],
          { ...notification, notificationType: id },
          { alertMemberIds },
        );

        yield* runNotificationFollowUp({
          afterCreate,
          context: eventIds,
          notificationType: id,
          payload,
          rows: created,
        });
        yield* deleteDigestState(scope, memberId);
      }),
    },
  }) as const;
