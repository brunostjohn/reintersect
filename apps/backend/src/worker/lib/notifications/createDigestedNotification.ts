// eslint-disable-next-line @typescript-eslint/no-unused-vars

import type { LayersProvidedByMainLiveUnmemoized } from "@/effects";
import type {
  CreateDigestedNotificationJobOptions,
  CreateNotificationContext,
  DigestOptions,
} from "./types";
import { captureException } from "@sentry/bun";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { log } from "@/log";
import { RedisClientService } from "@/services";
import {
  checkIfHasDigestKey,
  createDigestKeys,
  createNotifications,
  digestArrayKey,
  digestDateTimeKey,
  digestPayloadSchema,
  saveEventIdxToAllMembers,
  scheduleFollowingJobs,
  tryPipeline,
} from "./util";

export const createDigestedNotification = <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  MembersErrors,
  MembersDependencies extends LayersProvidedByMainLiveUnmemoized,
  CreateFirstErrors,
  CreateFirstDependencies extends LayersProvidedByMainLiveUnmemoized,
  CreateDigestedErrors,
  CreateDigestedDependencies extends LayersProvidedByMainLiveUnmemoized,
  ExtractGroupIdErrors,
  ExtractGroupIdDependencies extends LayersProvidedByMainLiveUnmemoized,
  ExtractIdErrors,
  ExtractIdDependencies extends LayersProvidedByMainLiveUnmemoized,
  Digest extends DigestOptions,
>({
  id,
  payload,
  membersToNotify,
  digest,
  createFirst,
  createDigested,
  extractGroupId,
  extractId,
  filterDigestedRecipient,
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
  Digest
>) =>
  ({
    id,
    payload,
    isDigested: true,
    first: {
      isJob: (jobId: string) => jobId.startsWith(id) && !jobId.startsWith(`${id}-digested`),
      parsePayload: (payloadUnknown: unknown) =>
        Schema.decodeUnknown(payload)(payloadUnknown).pipe(
          Effect.withSpan(`notifications.${id}.parsePayload`),
        ),
      run: Effect.fn(`notifications.${id}.first.run`)(function* (
        payload: Schema.Schema.Type<Schema.Struct<Fields>>,
        context: CreateNotificationContext,
      ) {
        const redis = yield* RedisClientService;

        const members = yield* membersToNotify(payload, context);
        const groupId = yield* extractGroupId(payload);
        const eventId = yield* extractId(payload);

        const groupedKey = `${digest.key}-${groupId}`;
        const hasDigestKey = yield* checkIfHasDigestKey(groupedKey, members);

        const membersToNotifyWithoutDigestKey = pipe(
          hasDigestKey,
          Array.filter(({ hasDigestKey }) => !hasDigestKey),
          Array.map(({ memberId }) => memberId),
        );
        const membersToNotifyWithDigestKey = pipe(
          hasDigestKey,
          Array.filter(({ hasDigestKey }) => hasDigestKey),
          Array.map(({ memberId }) => memberId),
        );

        yield* Effect.log(
          {
            members,
            groupId,
            eventId,
            groupedKey,
            membersToNotifyWithoutDigestKey,
            membersToNotifyWithDigestKey,
          },
          "First notification",
        );

        const txn = redis.getConnection.pipeline();

        if (membersToNotifyWithoutDigestKey.length > 0) {
          const firstNotification = yield* createFirst(payload);
          createDigestKeys(membersToNotifyWithoutDigestKey, groupedKey, txn);
          yield* createNotifications(
            membersToNotifyWithoutDigestKey,
            { ...firstNotification, notificationType: id },
            txn,
          );

          yield* scheduleFollowingJobs(
            membersToNotifyWithoutDigestKey,
            `${id}-digested`,
            digest,
            payload,
          );
        }

        if (membersToNotifyWithDigestKey.length > 0) {
          saveEventIdxToAllMembers(eventId, membersToNotifyWithDigestKey, groupedKey, txn);
        }

        yield* tryPipeline(async () => await txn.exec(), txn).pipe(
          Effect.andThen(Option.fromNullable),
          Effect.andThen(
            Array.forEach(([err]) => {
              if (err) {
                captureException(err);
                log.error({ err }, "Failed to handle digests");
              }
            }),
          ),
        );
      }),
    },

    digested: {
      id: `${id}-digested`,
      payload: digestPayloadSchema,
      isDigested: true,
      isJob: (jobId: string) => jobId.startsWith(`${id}-digested`),
      parsePayload: (payloadUnknown: unknown) =>
        Schema.decodeUnknown(digestPayloadSchema)(payloadUnknown).pipe(
          Effect.withSpan(`notifications.${id}.parsePayload`),
        ),
      run: Effect.fn(`notifications.${id}.digested.run`)(function* ({
        memberId,
        digestKey,
        payload,
      }: Schema.Schema.Type<typeof digestPayloadSchema>) {
        const redis = yield* RedisClientService;

        const groupId = yield* extractGroupId(payload);
        const groupedKey = `${digestKey}-${groupId}`;

        yield* Effect.log({ memberId, digestKey, payload, groupedKey }, "Digested notification");

        const txn = redis.getConnection.pipeline();

        txn.lrange(digestArrayKey(memberId, groupedKey), 0, -1);
        txn.del(digestArrayKey(memberId, groupedKey));
        txn.del(digestDateTimeKey(memberId, groupedKey));

        const results = yield* tryPipeline(async () => await txn.exec(), txn).pipe(
          Effect.andThen(Option.fromNullable),
          Effect.map(
            Array.map(([err, ...res]) => {
              if (err) {
                captureException(err);
                log.error({ err }, "Failed to handle digests");
              }

              return [err, ...res];
            }),
          ),
        );

        yield* Effect.log({ results }, "Digested notification results");

        const [err, collectedEventIdx] = results?.[0] ?? [null, null];
        results?.forEach(([err]) => {
          if (err) {
            captureException(err);
            log.error({ err }, "Failed to get collected event idx");
          }
        });

        if (err || !collectedEventIdx) {
          yield* Effect.logError({ err }, "Failed to get collected event idx");
          return;
        }

        const eventIdx = collectedEventIdx as string[];

        if (eventIdx.length === 0) {
          yield* Effect.annotateCurrentSpan({
            skipped: true,
            skippedReason: "Empty Digest Events List",
          });
          return;
        }

        if (filterDigestedRecipient) {
          const shouldSend = yield* filterDigestedRecipient(memberId, payload);
          if (!shouldSend) {
            yield* Effect.annotateCurrentSpan({
              skipped: true,
              skippedReason: "Recipient filtered out",
            });
            return;
          }
        }

        const notification = yield* createDigested(payload, eventIdx);

        yield* createNotifications([memberId], { ...notification, notificationType: id });
      }),
    },
  }) as const;
