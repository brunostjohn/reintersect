import type { ActivitySummaryScheduling } from "#activity/summary/scheduling";
import type { LayersProvidedByMainLive } from "#layers";
import type { NotificationRelevanceScheduling } from "#notifications/relevance";
import type { NotificationsOnWorker } from "#services/notificationsOnWorker";
import { Array, Effect, Layer, Option } from "effect";
import { FailedToFindNotificationForJobError } from "#exports/errors/index";
import { makeNotificationWorker, type QueuedNotificationJob } from "#services/notificationWorker";
import { notifications } from "./notificationsList";

export const NotificationsLive = Layer.scopedDiscard(
  Effect.gen(function* () {
    yield* makeNotificationWorker<
      | LayersProvidedByMainLive
      | ActivitySummaryScheduling
      | NotificationRelevanceScheduling
      | NotificationsOnWorker
    >(processQueuedNotificationJob).pipe(Effect.withSpan("notifications.worker.acquire"));
    return yield* Effect.never;
  }),
);

export const processQueuedNotificationJob = Effect.fn("notifications.processQueuedJob")(function* (
  queuedJob: QueuedNotificationJob,
) {
  const {
    name,
    data: { actorId, notificationId, payload },
  } = queuedJob;

  yield* Effect.logTrace(`running notification job for ${name}`);

  const notification = Array.findFirst(notifications, ({ id }) => id === notificationId).pipe(
    Option.orElse(() => Array.findFirst(notifications, matchesName(name))),
  );

  if (Option.isNone(notification)) {
    yield* logUnknownNotificationJob(
      queuedJob,
      new FailedToFindNotificationForJobError({ jobId: name }),
    );
    return;
  }

  const { value: resolvedNotification } = notification;

  yield* Effect.annotateCurrentSpan({
    jobId: resolvedNotification.id,
    foundJob: true,
  });
  yield* Effect.logTrace(`found notification job ${resolvedNotification.id} for name ${name}`);

  yield* runResolvedJob({
    job: resolvedNotification,
    actorId,
    name,
    payload,
  }).pipe(
    Effect.tapError((cause) =>
      Effect.gen(function* () {
        yield* Effect.logError(`failed to run notification job ${resolvedNotification.id}`, {
          cause,
        });
        yield* Effect.annotateCurrentSpan({ failed: true, retryable: true });
      }),
    ),
    Effect.tap(() =>
      Effect.gen(function* () {
        yield* Effect.logDebug(`successfully ran notification job ${resolvedNotification.id}`);
        yield* Effect.annotateCurrentSpan({ success: true });
      }),
    ),
  );
});

const logUnknownNotificationJob = (queuedJob: QueuedNotificationJob, cause: unknown) =>
  Effect.gen(function* () {
    const { name } = queuedJob;
    yield* Effect.annotateCurrentSpan({
      foundJob: false,
      failed: true,
      retryable: false,
      failureReason: "unknown-notification-job",
    });
    yield* Effect.logError(`failed to find notification job with id ${name}`, { cause });
  });

const matchesName = (name: string) => (notification: (typeof notifications)[number]) =>
  notification.isDigested
    ? notification.first.isJob(name) || notification.digested.isJob(name)
    : notification.isJob(name);

interface RunResolvedJobOptions {
  job: (typeof notifications)[number];
  actorId: string | undefined;
  payload: unknown;
  name: string;
}

const runResolvedJob = Effect.fn("runResolvedJob")(function* ({
  job,
  actorId,
  name,
  payload: payloadUnknown,
}: RunResolvedJobOptions) {
  if (!job.isDigested) {
    const payload = yield* job.parsePayload(payloadUnknown);
    // todo: fix type error
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return yield* job.run(payload as any, { actorId });
  }

  const { digested, first } = job;

  if (first.isJob(name)) {
    const payload = yield* first.parsePayload(payloadUnknown);
    // todo: fix type error
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return yield* first.run(payload as any, { actorId });
  }

  if (digested.isJob(name)) {
    const payload = yield* digested.parsePayload(payloadUnknown);
    // todo: fix type error
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return yield* digested.run(payload as any);
  }

  return yield* new FailedToFindNotificationForJobError({ jobId: name });
});
