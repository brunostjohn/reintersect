import type { Notifications } from "@/exports/services/notifications";
import type { LayersProvidedByMainLive } from "@/layers";
import type { SearchSyncScheduler } from "@/services/searchSync";
import type { CreateJobProcessorOptions, ProcessQueuedJobOptions, QueuedJob } from "./types";
import * as OtelApi from "@opentelemetry/api";
import { continueTrace, startSpan } from "@sentry/node";
import { Effect, Option, Runtime, Schema } from "effect";

const tracer = OtelApi.trace.getTracer("reintersect-background-jobs");

const queuedJobId = <Fields extends Schema.Struct.Fields>(job: QueuedJob<Fields>) =>
  job.id ?? job.data.id;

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

  const payload = yield* Schema.decodeUnknown(payloadSchema)(job.data.payload).pipe(
    Effect.tapError(() =>
      Effect.logError(`Failed to decode ${definitionId} job payload`, { jobId }),
    ),
  );

  yield* run(payload, Option.fromNullable(job.data.mutationId)).pipe(
    Effect.tap(() => Effect.logDebug(`Completed ${definitionId} job`, { jobId })),
    Effect.onError(() => Effect.logError(`Failed to run ${definitionId} job`, { jobId })),
  );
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
          await continueTrace(
            { baggage: job.data.sentryBaggage, sentryTrace: job.data.sentryTrace },
            async () => {
              await startSpan(
                {
                  attributes: {
                    "messaging.destination.name": `background-jobs::job-{${definitionId}}`,
                    "messaging.message.body.size": JSON.stringify(job.data.payload).length,
                    "messaging.message.id": job.id,
                    "messaging.message.receive.latency": Date.now() - job.data.timestamp,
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
