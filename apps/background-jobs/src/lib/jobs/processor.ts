import type { Notifications } from "#exports/services/notifications";
import type { LayersProvidedByMainLive } from "#layers";
import type { SearchSyncScheduler } from "#services/searchSync";
import type { CreateJobProcessorOptions, ProcessQueuedJobOptions, QueuedJob } from "./types";
import * as OtelApi from "@opentelemetry/api";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import * as Sentry from "@sentry/node";
import { UnrecoverableError } from "bullmq";
import { Cause, Effect, Option, Runtime, Schema } from "effect";
import { PersistCronCheckInError } from "#exports/errors/index";
import { withCronCheckIn } from "./cronCheckIn";

const tracer = OtelApi.trace.getTracer("reintersect-background-jobs");

const queuedJobId = <Fields extends Schema.Struct.Fields>(job: QueuedJob<Fields>) =>
  job.id ?? job.data.id;

const isTerminalAttempt = <Fields extends Schema.Struct.Fields>(job: QueuedJob<Fields>) =>
  job.attemptsMade + 1 >= Math.max(job.opts.attempts ?? 0, 1);

const isTerminalFailure = <Fields extends Schema.Struct.Fields>(
  job: QueuedJob<Fields>,
  cause: Cause.Cause<unknown>,
) => {
  const error = Cause.squash(cause);

  return (
    isTerminalAttempt(job) ||
    error instanceof UnrecoverableError ||
    (error instanceof Error && error.name === "UnrecoverableError")
  );
};

const reportQueuedJobFailure = <Fields extends Schema.Struct.Fields>(
  definitionId: string,
  job: QueuedJob<Fields>,
  cause: Cause.Cause<unknown>,
) =>
  Effect.sync(() => {
    const maxAttempts = Math.max(job.opts.attempts ?? 0, 1);

    Sentry.withScope((scope) => {
      scope.setTag("worker.job", definitionId);
      scope.setTag("worker.terminal_attempt", isTerminalAttempt(job));
      scope.setContext("background_job", {
        attemptNumber: job.attemptsMade + 1,
        bullmqJobId: job.id,
        dataId: job.data.id,
        jobId: definitionId,
        maxAttempts,
      });
      Sentry.captureException(Cause.squash(cause));
    });
  }).pipe(
    logAndIgnoreFailure({
      label: "Failed to capture background job failure",
      context: { jobId: queuedJobId(job) },
    }),
  );

const persistCronCheckInId = <Fields extends Schema.Struct.Fields>(
  job: QueuedJob<Fields>,
  checkInId: string,
) =>
  Effect.tryPromise({
    try: () => job.updateData({ ...job.data, cronCheckInId: checkInId }),
    catch: (error) =>
      new PersistCronCheckInError({
        jobId: queuedJobId(job),
        originalError: Option.some(error),
      }),
  });

export const processQueuedJob = Effect.fn("worker.processQueuedJob")(function* <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
  Dependencies extends LayersProvidedByMainLive | Notifications | SearchSyncScheduler,
>({
  definitionId,
  job,
  payloadSchema,
  run,
}: ProcessQueuedJobOptions<Id, Fields, Errors, Dependencies>) {
  const jobId = queuedJobId(job);

  yield* Effect.annotateCurrentSpan({
    "job.attempts": job.attemptsMade,
    "job.definition_id": definitionId,
    "job.id": jobId,
  });
  yield* Effect.logDebug(`Running ${definitionId} job`, { jobId });

  yield* withCronCheckIn({
    checkInId: job.data.cronCheckInId,
    cron: job.data.cron,
    effect: Effect.gen(function* () {
      const payload = yield* Schema.decodeUnknown(payloadSchema)(job.data.payload).pipe(
        Effect.tapError(() =>
          Effect.logError(`Failed to decode ${definitionId} job payload`, { jobId }),
        ),
      );

      yield* run(payload, Option.fromNullable(job.data.mutationId)).pipe(
        Effect.tap(() => Effect.logDebug(`Completed ${definitionId} job`, { jobId })),
        Effect.onError(() => Effect.logError(`Failed to run ${definitionId} job`, { jobId })),
      );
    }),
    isTerminalFailure: (cause) => isTerminalFailure(job, cause),
    onCheckInStarted: (checkInId) => persistCronCheckInId(job, checkInId),
  }).pipe(Effect.tapErrorCause((cause) => reportQueuedJobFailure(definitionId, job, cause)));
});

export const createJobProcessor =
  <Fields extends Schema.Struct.Fields, Requirements>({
    definitionId,
    processJob,
    runtime,
  }: CreateJobProcessorOptions<Fields, Requirements>) =>
  async (job: QueuedJob<Fields>) => {
    await tracer.startActiveSpan(
      `worker.${definitionId}.process`,
      {
        attributes: {
          "job.attempts": job.attemptsMade,
          "job.id": queuedJobId(job),
          "job.name": job.name,
          "job.queue": `background-jobs::job-{${definitionId}}`,
        },
      },
      async (span) => {
        try {
          await Sentry.startSpan(
            {
              attributes: {
                "messaging.destination.name": `background-jobs::job-{${definitionId}}`,
                "messaging.message.body.size": JSON.stringify(job.data.payload).length,
                "messaging.message.id": job.id,
                "messaging.message.receive.latency": Date.now() - job.timestamp,
                "messaging.message.retry.count": job.attemptsMade,
              },
              name: "background-jobs-consumer-run",
              op: "queue.process",
            },
            async () => {
              await Runtime.runPromise(runtime)(
                processJob(job).pipe(Effect.withSpan(`worker.${definitionId}.run`)),
              );
            },
          );
        } catch (error) {
          if (error instanceof Error) span.recordException(error);
          span.setStatus({ code: OtelApi.SpanStatusCode.ERROR });
          throw error;
        } finally {
          span.end();
        }
      },
    );
  };
