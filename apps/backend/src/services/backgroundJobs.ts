import { Effect, Schema, Option } from "effect";
import { RedisClientService } from "./redis";
import { JobsOptions, Queue } from "bullmq";
import { JobIds, jobs } from "@/worker/jobsList";
import { createId } from "@paralleldrive/cuid2";
import { getTraceData } from "@sentry/node";
import { TransactionService } from "@/zero/mutations/effect/txnService";

export class GetQueueError extends Schema.TaggedError<GetQueueError>("GetQueueError")(
  "GetQueueError",
  {
    jobId: Schema.String,
    originalError: Schema.Option(Schema.Any),
  }
) {}

export class AddJobError extends Schema.TaggedError<AddJobError>("AddJobError")("AddJobError", {
  jobId: Schema.String,
  originalError: Schema.Option(Schema.Any),
}) {}

export class BackgroundJobs extends Effect.Service<BackgroundJobs>()(
  "@reintersect/backend/backgroundJobs/BackgroundJobs",
  {
    effect: Effect.gen(function* () {
      const jobsMap = new Map<string, Queue>();
      for (const job of jobs) {
        const queueClient = yield* job.client;
        jobsMap.set(job.id, queueClient);
      }

      const scheduleJob = Effect.fn("backgroundJobs.scheduleJob")(function* (
        jobId: JobIds,
        {
          payload,
          idempotencyKey,
          ...options
        }: {
          payload: Schema.Struct.Type<(typeof jobs)[number]["payload"]["fields"]>;
          idempotencyKey?: string;
        } & JobsOptions
      ) {
        const queue = yield* Effect.try({
          try: () => jobsMap.get(jobId),
          catch: (error) => new GetQueueError({ jobId, originalError: Option.fromNullable(error) }),
        }).pipe(
          Effect.andThen(Option.fromNullable),
          Effect.mapError(
            (error) => new GetQueueError({ jobId, originalError: Option.fromNullable(error) })
          )
        );

        yield* Effect.logDebug(`Adding job ${jobId} to queue ${queue.name}`, {
          payload,
          idempotencyKey,
          options,
        });

        const tx = yield* Effect.serviceOption(TransactionService);

        const { "sentry-trace": sentryTrace, baggage: sentryBaggage } = getTraceData();
        return yield* Effect.tryPromise({
          try: () =>
            queue.add(
              `${jobId}-${idempotencyKey}`,
              {
                payload,
                sentryTrace,
                sentryBaggage,
                timestamp: Date.now(),
                id: createId(),
                jobId,
                mutationId: tx._tag === "Some" ? tx.value.mutationID : undefined,
              },
              { ...options, jobId: `${jobId}-${idempotencyKey}` }
            ),
          catch: (error) => new AddJobError({ jobId, originalError: Option.fromNullable(error) }),
        }).pipe(
          Effect.mapError(
            (error) => new AddJobError({ jobId, originalError: Option.fromNullable(error) })
          )
        );
      });

      const finalServiceMembers = {
        getQueue: Effect.fn("backgroundJobs.getQueue")(function* (jobId: string) {
          return yield* Effect.try({
            try: () => jobsMap.get(jobId),
            catch: (error) =>
              new GetQueueError({ jobId, originalError: Option.fromNullable(error) }),
          }).pipe(
            Effect.andThen(Option.fromNullable),
            Effect.mapError(
              (error) => new GetQueueError({ jobId, originalError: Option.fromNullable(error) })
            )
          );
        }),
        scheduleJob: scheduleJob,
      };

      (scheduleJob as typeof scheduleJob & typeof finalServiceMembers).getQueue =
        finalServiceMembers.getQueue;
      (scheduleJob as typeof scheduleJob & typeof finalServiceMembers).scheduleJob =
        finalServiceMembers.scheduleJob;

      return scheduleJob as typeof scheduleJob & typeof finalServiceMembers;
    }),
    dependencies: [RedisClientService.Default],
  }
) {}
