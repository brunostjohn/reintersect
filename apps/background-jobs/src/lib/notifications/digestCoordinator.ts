import type { ChainableCommander } from "ioredis";
import type { DigestDuration, Notification } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services";
import { captureException } from "@sentry/bun";
import { Array, Duration, Effect, Option, pipe } from "effect";
import { type NotificationQueueData, NotificationsOnWorker } from "#services/index";
import { tryPipeline } from "./redis";
import { createNotifications } from "./util";

export interface DigestScope {
  notificationId: string;
  groupId: string;
}

interface CoordinateDigestEventOptions<FirstError, FirstRequirements> {
  memberIds: string[];
  scope: DigestScope;
  eventId: string;
  digest: DigestDuration;
  payload: unknown;
  createFirst: Effect.Effect<Notification, FirstError, FirstRequirements>;
}

interface DigestRecipients {
  membersStartingDigest: string[];
  membersJoiningDigest: string[];
}

interface InitializeDigestOptions<FirstError, FirstRequirements> {
  memberIds: string[];
  scope: DigestScope;
  digest: DigestDuration;
  payload: unknown;
  createFirst: Effect.Effect<Notification, FirstError, FirstRequirements>;
  pipeline: ChainableCommander;
}

interface ScheduleDigestJobsOptions {
  memberIds: string[];
  scope: DigestScope;
  digest: DigestDuration;
  payload: unknown;
}

export const makeDigestScope = (notificationId: string, groupId: string): DigestScope => ({
  notificationId,
  groupId,
});

export const digestRecipientScopeId = (scope: DigestScope, memberId: string) =>
  JSON.stringify([scope.notificationId, scope.groupId, memberId]);

const digestRedisKey = (scope: DigestScope, memberId: string) =>
  `reintersect::digests::{${digestRecipientScopeId(scope, memberId)}}`;

export const digestArrayKey = (scope: DigestScope, memberId: string) =>
  `${digestRedisKey(scope, memberId)}::events`;

export const digestClaimKey = (scope: DigestScope, memberId: string) =>
  `${digestRedisKey(scope, memberId)}::claim`;

const redisPipelineResultError = (message: string, originalError?: unknown) =>
  new RedisError({
    cause: new RedisGenericCause({ message, originalError }),
  });

const claimDigestRecipients = Effect.fn("notifications.claimDigestRecipients")(function* (
  scope: DigestScope,
  memberIds: string[],
) {
  const redis = yield* RedisClientService;
  const pipeline = redis.getConnection.pipeline();
  const claimedAt = Date.now();

  pipe(
    memberIds,
    Array.forEach(
      (memberId) => void pipeline.set(digestClaimKey(scope, memberId), claimedAt, "NX"),
    ),
  );

  const results = yield* tryPipeline(async () => await pipeline.exec(), pipeline);

  if (!results || results.length !== memberIds.length) {
    return yield* Effect.fail(
      redisPipelineResultError("Redis returned an invalid digest claim result"),
    );
  }

  const failedResult = Array.findFirst(results, ([error]) => error !== null);
  if (Option.isSome(failedResult)) {
    return yield* Effect.fail(
      redisPipelineResultError("Failed to claim digest key", failedResult.value[0]),
    );
  }

  const recipients: DigestRecipients = {
    membersStartingDigest: [],
    membersJoiningDigest: [],
  };

  memberIds.forEach((memberId, index) => {
    if (results[index]?.[1] === "OK") {
      recipients.membersStartingDigest.push(memberId);
    } else {
      recipients.membersJoiningDigest.push(memberId);
    }
  });

  return recipients;
});

const releaseDigestClaims = Effect.fn("notifications.releaseDigestClaims")(function* (
  scope: DigestScope,
  memberIds: string[],
) {
  const redis = yield* RedisClientService;
  const pipeline = redis.getConnection.pipeline();

  pipe(
    memberIds,
    Array.forEach((memberId) => void pipeline.del(digestClaimKey(scope, memberId))),
  );

  const results = yield* tryPipeline(async () => await pipeline.exec(), pipeline);
  if (!results || results.length !== memberIds.length) {
    return yield* Effect.fail(
      redisPipelineResultError("Redis returned an invalid digest release result"),
    );
  }

  const failedResult = Array.findFirst(results, ([error]) => error !== null);
  if (Option.isSome(failedResult)) {
    return yield* Effect.fail(
      redisPipelineResultError("Failed to release digest key", failedResult.value[0]),
    );
  }
});

const scheduleDigestJobs = Effect.fn("notifications.scheduleDigestJobs")(function* ({
  memberIds,
  scope,
  digest,
  payload,
}: ScheduleDigestJobsOptions) {
  const queue = yield* NotificationsOnWorker;
  const timestamp = Date.now();
  const jobId = `${scope.notificationId}-digested`;

  const jobs = pipe(
    memberIds,
    Array.map((memberId) => ({
      name: `${jobId}-${memberId}`,
      data: {
        id: createId(),
        jobId,
        notificationId: jobId,
        timestamp,
        payload: {
          groupId: scope.groupId,
          memberId,
          payload,
        },
      } satisfies NotificationQueueData,
      opts: {
        delay: Duration.toMillis(digest),
        deduplication: {
          id: digestRecipientScopeId(scope, memberId),
        },
      },
    })),
  );

  yield* queue.addBulk(jobs);
});

const logRollbackFailure = (message: string, context: Record<string, unknown>) =>
  Effect.catchAllCause((cause) => Effect.logError(message, { cause, ...context }));

const initializeDigest = Effect.fn("notifications.initializeDigest")(function* <
  FirstError,
  FirstRequirements,
>({
  memberIds,
  scope,
  digest,
  payload,
  createFirst,
  pipeline,
}: InitializeDigestOptions<FirstError, FirstRequirements>) {
  const firstNotification = yield* createFirst;
  yield* createNotifications(
    memberIds,
    { ...firstNotification, notificationType: scope.notificationId },
    pipeline,
  );

  yield* scheduleDigestJobs({ memberIds, scope, digest, payload }).pipe(
    Effect.catchTag("AddBulkError", (error) =>
      Effect.gen(function* () {
        yield* Effect.sync(() => captureException(error));
        yield* Effect.logError(
          "Failed to schedule digest; keeping first notification and releasing claims",
          { error, scope, memberIds },
        );
        yield* releaseDigestClaims(scope, memberIds).pipe(
          logRollbackFailure("Failed to release digest claims after scheduling failure", {
            scope,
            memberIds,
          }),
        );
      }),
    ),
  );
});

const saveEventIdxToAllMembers = (
  eventId: string,
  memberIds: string[],
  scope: DigestScope,
  pipeline: ChainableCommander,
) =>
  pipe(
    memberIds,
    Array.forEach((memberId) => void pipeline.lpush(digestArrayKey(scope, memberId), eventId)),
  );

const executeDigestPipeline = Effect.fn("notifications.executeDigestPipeline")(function* (
  pipeline: ChainableCommander,
) {
  const results = yield* tryPipeline(async () => await pipeline.exec(), pipeline);
  if (!results) {
    return yield* Effect.fail(redisPipelineResultError("Redis returned no digest pipeline result"));
  }

  for (const [error] of results) {
    if (error) {
      captureException(error);
      yield* Effect.logError("Failed to update digest state", { error });
    }
  }
});

export const coordinateDigestEvent = Effect.fn("notifications.coordinateDigestEvent")(function* <
  FirstError,
  FirstRequirements,
>({
  memberIds,
  scope,
  eventId,
  digest,
  payload,
  createFirst,
}: CoordinateDigestEventOptions<FirstError, FirstRequirements>) {
  const redis = yield* RedisClientService;
  const pipeline = redis.getConnection.pipeline();
  const recipients = yield* claimDigestRecipients(scope, memberIds);

  if (recipients.membersStartingDigest.length > 0) {
    yield* initializeDigest({
      memberIds: recipients.membersStartingDigest,
      scope,
      digest,
      payload,
      createFirst,
      pipeline,
    }).pipe(
      Effect.onError(() =>
        releaseDigestClaims(scope, recipients.membersStartingDigest).pipe(
          logRollbackFailure("Failed to release digest claims after initialization failure", {
            scope,
            memberIds: recipients.membersStartingDigest,
          }),
        ),
      ),
    );
  }

  saveEventIdxToAllMembers(eventId, recipients.membersJoiningDigest, scope, pipeline);
  yield* executeDigestPipeline(pipeline);

  return recipients;
});
