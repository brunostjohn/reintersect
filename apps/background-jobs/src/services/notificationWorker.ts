import type { TraceContext } from "@reintersect/effect/utils";
import type { Job } from "bullmq";
import {
  type AnalyticsProduct,
  AnalyticsProductSchema,
  CurrentProduct,
} from "@reintersect/effect/product";
import { RedisClientService } from "@reintersect/effect/services";
import { traceContextLinks } from "@reintersect/effect/utils";
import * as Sentry from "@sentry/node";
import { Worker } from "bullmq";
import { Cause, Clock, Effect, Option, Runtime, Schema } from "effect";
import { CreateWorkerError } from "#exports/errors/index";
import { DigestPayloadSchema } from "#lib/notifications/util";
import { withActiveOtelSpanContext } from "#lib/telemetry/withActiveOtelSpanContext";
import { createWorkerTelemetry } from "./workerTelemetry";
import { runInRootTraceContext } from "./workerTraceContext";

export interface NotificationQueueData {
  id: string;
  jobId: string;
  payload: unknown;
  notificationId: string;
  timestamp: number;
  actorId?: string;
  product?: AnalyticsProduct;
  traceContext?: TraceContext;
}

export type QueuedNotificationJob = Job<NotificationQueueData>;

export const createNotificationProcessor =
  <R>(
    runtime: Runtime.Runtime<R>,
    processJob: (job: QueuedNotificationJob) => Effect.Effect<void, unknown, R>,
  ) =>
  async (job: QueuedNotificationJob) => {
    await Runtime.runPromise(runtime)(
      withActiveOtelSpanContext(
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;

          yield* Effect.annotateCurrentSpan({
            "messaging.message.id": job.id,
            "messaging.destination.name": "background-jobs::notifications",
            "messaging.message.body.size": JSON.stringify(job.data.payload).length,
            "messaging.message.retry.count": job.attemptsMade,
            "messaging.system": "bullmq",
            "notification.id": job.data.notificationId,
            ...(typeof job.data.timestamp === "number"
              ? { "messaging.message.receive.latency": now - job.data.timestamp }
              : {}),
          });

          yield* processJob(job).pipe(
            Effect.locally(
              CurrentProduct,
              Schema.decodeUnknownOption(AnalyticsProductSchema)(job.data.product).pipe(
                Option.getOrElse(() => "unknown" as const),
              ),
            ),
            Effect.catchAllCause((cause) =>
              Effect.gen(function* () {
                yield* reportNotificationJobFailure(job, cause);
                return yield* Effect.failCause(cause);
              }),
            ),
          );
        }).pipe(
          Effect.withSpan("worker.notification.process", {
            attributes: { "sentry.op": "queue.process" },
            kind: "consumer",
            links: traceContextLinks(job.data.traceContext),
          }),
        ),
      ),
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
        runInRootTraceContext(
          () =>
            new Worker<NotificationQueueData>(
              "background-jobs#{notifications}",
              createNotificationProcessor(runtime, processJob),
              {
                connection: redis.getConnection,
                removeOnComplete: {
                  count: 1000,
                },
                removeOnFail: {
                  count: 5000,
                },
                concurrency: 10,
                telemetry: createWorkerTelemetry("background-jobs-notifications"),
              },
            ),
        ),
      catch: (error) => new CreateWorkerError({ originalError: Option.fromNullable(error) }),
    });

    yield* Effect.addFinalizer(() => Effect.promise(() => worker.close()));
  });

const NOTIFICATION_QUEUE = "background-jobs-notifications";
const DigestGroupIdSchema = DigestPayloadSchema.pick("groupId");

const reportNotificationJobFailure = (job: QueuedNotificationJob, cause: Cause.Cause<unknown>) =>
  Effect.gen(function* () {
    yield* Effect.logError(`notification job ${job.name} failed`, { cause });
    yield* captureNotificationJobFailure(job, Cause.squash(cause));
  });

const getAttemptContext = (job: QueuedNotificationJob) => {
  const maxAttempts = job.opts?.attempts ?? 1;
  const attemptNumber = job.attemptsMade + 1;
  const isTerminalAttempt = attemptNumber >= maxAttempts;

  return {
    attemptNumber,
    previousAttemptsMade: job.attemptsMade,
    maxAttempts,
    isTerminalAttempt,
    willRetry: !isTerminalAttempt,
  };
};

const getDigestGroupId = (payload: unknown) =>
  Option.getOrUndefined(
    Schema.decodeUnknownOption(DigestGroupIdSchema)(payload).pipe(
      Option.map(({ groupId }) => groupId),
    ),
  );

const captureNotificationJobFailure = (job: QueuedNotificationJob, error: unknown) =>
  Effect.sync(() => {
    const attemptContext = getAttemptContext(job);
    const digestGroupId = getDigestGroupId(job.data.payload);

    Sentry.withScope((scope) => {
      scope.setTag("worker.queue", NOTIFICATION_QUEUE);
      scope.setTag("worker.kind", "notification");
      scope.setTag("notification.type", job.data.notificationId);
      scope.setTag("notification.terminal_attempt", attemptContext.isTerminalAttempt);
      scope.setContext("notification_job", {
        bullmqJobId: job.id,
        dataId: job.data.id,
        jobId: job.data.jobId,
        name: job.name,
        notificationId: job.data.notificationId,
        queue: NOTIFICATION_QUEUE,
        ...attemptContext,
        ...(digestGroupId === undefined ? {} : { digestGroupId }),
      });

      // Preserve Sentry's stack-based default grouping. BullMQ job names contain
      // recipient/idempotency identifiers, so using them as a fingerprint would split
      // occurrences of the same defect into separate issues.
      Sentry.captureException(error);
    });
  }).pipe(
    Effect.asVoid,
    Effect.catchAllCause((captureCause) =>
      Effect.logError("failed to capture notification job failure", {
        cause: captureCause,
      }),
    ),
  );
