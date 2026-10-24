import type { CreateJobProcessorOptions, ProcessQueuedJobOptions, QueuedJob } from "./types";
import { AnalyticsProductSchema, CurrentProduct } from "@reintersect/effect/product";
import { logAndIgnoreFailure, traceContextLinks } from "@reintersect/effect/utils";
import * as Sentry from "@sentry/node";
import { UnrecoverableError } from "bullmq";
import { Cause, Clock, Duration, Effect, Option, Runtime, Schedule, Schema } from "effect";
import { PersistCronCheckInError } from "#exports/errors/index";
import { withActiveOtelSpanContext } from "#lib/telemetry/withActiveOtelSpanContext";
import { withCronCheckIn } from "./cronCheckIn";
import { CurrentQueuedJob } from "./queuedJob";

const RECORD_TERMINAL_FAILURE_RETRY = Schedule.exponential(Duration.seconds(1)).pipe(
  Schedule.intersect(Schedule.recurs(4)),
  Schedule.jitteredWith({ min: 0.8, max: 1.2 }),
);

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
  Dependencies,
>({
  definitionId,
  job,
  payloadSchema,
  run,
  onFinalFailure,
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
        Effect.provideService(CurrentQueuedJob, { id: jobId }),
        Effect.tap(() => Effect.logDebug(`Completed ${definitionId} job`, { jobId })),
        Effect.onError((cause) =>
          Effect.logError(`Failed to run ${definitionId} job`, { jobId, cause }),
        ),
        Effect.tapErrorCause((cause) =>
          isTerminalFailure(job, cause) && onFinalFailure
            ? onFinalFailure(payload, cause).pipe(
                Effect.retry(RECORD_TERMINAL_FAILURE_RETRY),
                Effect.tapErrorCause((failureCause) =>
                  reportQueuedJobFailure(`${definitionId}.onFinalFailure`, job, failureCause),
                ),
                logAndIgnoreFailure({
                  label: `Failed to record terminal ${definitionId} job failure`,
                  context: { jobId },
                }),
                Effect.withSpan(`worker.${definitionId}.onFinalFailure`),
              )
            : Effect.void,
        ),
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
    await Runtime.runPromise(runtime)(
      withActiveOtelSpanContext(
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;

          yield* Effect.annotateCurrentSpan({
            "messaging.destination.name": `background-jobs::job-{${definitionId}}`,
            "messaging.message.body.size": JSON.stringify(job.data.payload).length,
            "messaging.message.id": job.id,
            "messaging.message.receive.latency": now - job.timestamp,
            "messaging.message.retry.count": job.attemptsMade,
            "messaging.system": "bullmq",
            "job.attempts": job.attemptsMade,
            "job.id": queuedJobId(job),
            "job.name": job.name,
            "job.queue": `background-jobs::job-{${definitionId}}`,
          });

          yield* processJob(job).pipe(
            Effect.locally(
              CurrentProduct,
              Schema.decodeUnknownOption(AnalyticsProductSchema)(job.data.product).pipe(
                Option.getOrElse(() => "unknown" as const),
              ),
            ),
            Effect.withSpan(`worker.${definitionId}.run`),
          );
        }).pipe(
          Effect.withSpan(`worker.${definitionId}.process`, {
            attributes: { "sentry.op": "queue.process" },
            kind: "consumer",
            links: traceContextLinks(job.data.traceContext),
          }),
        ),
      ),
    );
  };
