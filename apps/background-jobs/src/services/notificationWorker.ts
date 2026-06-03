import type { Job } from "bullmq";
import { RedisClientService } from "@reintersect/effect/services";
import * as Sentry from "@sentry/node";
import { Worker } from "bullmq";
import { BullMQOtel } from "bullmq-otel";
import { Cause, Effect, Option, Runtime } from "effect";
import { CreateWorkerError } from "@/exports/errors";

export interface NotificationQueueData {
  id: string;
  jobId: string;
  payload: unknown;
  notificationId: string;
  timestamp: number;
  actorId?: string;
  sentryTrace?: string;
  sentryBaggage?: string;
}

export type QueuedNotificationJob = Job<NotificationQueueData>;

export const createNotificationProcessor =
  <R>(
    runtime: Runtime.Runtime<R>,
    processJob: (job: QueuedNotificationJob) => Effect.Effect<void, unknown, R>,
  ) =>
  async (job: QueuedNotificationJob) => {
    await Sentry.continueTrace(
      { sentryTrace: job.data.sentryTrace, baggage: job.data.sentryBaggage },
      async () => {
        await Sentry.startSpan(
          {
            name: "background-jobs-consumer-run",
            op: "queue.process",
            attributes: {
              "messaging.message.id": job.id,
              "messaging.destination.name": "background-jobs::notifications",
              "messaging.message.body.size": JSON.stringify(job.data.payload).length,
              "messaging.message.receive.latency": job.data.timestamp
                ? Date.now() - job.data.timestamp
                : undefined,
              "messaging.message.retry.count": job.attemptsMade,
            },
          },
          async () => {
            await Runtime.runPromise(runtime)(
              processJob(job).pipe(
                Effect.catchAllCause((cause) =>
                  Effect.gen(function* () {
                    yield* reportTerminalNotificationJobFailure(job, cause);
                    return yield* Effect.failCause(cause);
                  }),
                ),
              ),
            );
          },
        );
      },
    );
  };

export const makeNotificationWorker = <R>(
  processJob: (job: QueuedNotificationJob) => Effect.Effect<void, unknown, R>,
) =>
  Effect.gen(function* () {
    const redis = yield* RedisClientService;
    const runtime = yield* Effect.runtime<R>();

    const worker = yield* Effect.try({
      try: () =>
        new Worker<NotificationQueueData>(
          "background-jobs#{notifications}",
          createNotificationProcessor(runtime, processJob),
          {
            // @ts-expect-error - errors because our type union is different than theirs
            connection: redis.getConnection,
            removeOnComplete: {
              count: 1000,
            },
            removeOnFail: {
              count: 5000,
            },
            concurrency: 10,
            telemetry: new BullMQOtel("background-jobs-notifications"),
          },
        ),
      catch: (error) => new CreateWorkerError({ originalError: Option.fromNullable(error) }),
    });

    yield* Effect.addFinalizer(() => Effect.promise(() => worker.close()));
  });

const reportTerminalNotificationJobFailure = (
  job: QueuedNotificationJob,
  cause: Cause.Cause<unknown>,
) =>
  Effect.gen(function* () {
    yield* Effect.logError(`notification job ${job.name} failed`, { cause });

    if (!isTerminalAttempt(job)) {
      return;
    }

    yield* captureNotificationJobFailure(job, Cause.squash(cause));
  });

const isTerminalAttempt = (job: QueuedNotificationJob) => {
  const attempts = job.opts?.attempts ?? 1;

  return job.attemptsMade + 1 >= attempts;
};

const captureNotificationJobFailure = (job: QueuedNotificationJob, error: unknown) =>
  Effect.sync(() => {
    Sentry.withScope((scope) => {
      scope.setTag("worker.queue", "background-jobs-notifications");
      scope.setTag("worker.kind", "notification");
      scope.setContext("notification_job", {
        bullmqJobId: job.id,
        name: job.name,
        notificationId: job.data.notificationId,
        attemptNumber: job.attemptsMade + 1,
        previousAttemptsMade: job.attemptsMade,
        maxAttempts: job.opts?.attempts ?? 1,
      });
      Sentry.captureException(error);
    });
  }).pipe(
    Effect.asVoid,
    Effect.catchAllCause((captureCause) =>
      Effect.logError("failed to capture terminal notification job failure", {
        cause: captureCause,
      }),
    ),
  );
