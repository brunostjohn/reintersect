import type { Queue } from "bullmq";
import type { ScheduleJobArguments } from "#exports/services/jobScheduling";
import { createId } from "@paralleldrive/cuid2";
import { TransactionService } from "@reintersect/effect/clientServices";
import { CurrentProduct } from "@reintersect/effect/product";
import { RedisClientService } from "@reintersect/effect/services";
import { currentTraceContext } from "@reintersect/effect/utils";
import { Clock, Effect, FiberRef, Option } from "effect";
import { AddJobError, GetQueueError } from "#exports/errors/index";
import { jobDefinitions } from "#jobDefinitionsList";
import { encodeJobPayload } from "#jobRegistry";
import { enqueueWithResilience } from "#lib/jobs/enqueueWithResilience";

export class BackgroundJobs extends Effect.Service<BackgroundJobs>()(
  "@reintersect/backend/backgroundJobs/BackgroundJobs",
  {
    scoped: Effect.gen(function* () {
      const queues = yield* Effect.forEach(jobDefinitions, (job) =>
        Effect.acquireRelease(job.client, (queue) =>
          Effect.tryPromise(() => queue.close()).pipe(Effect.ignoreLogged),
        ).pipe(Effect.map((queue) => [job.id, queue] as const)),
      );
      const jobsMap = new Map<string, Queue>(queues);

      const scheduleJobImplementation = Effect.fn("backgroundJobs.scheduleJob")(function* (
        ...[jobId, request]: ScheduleJobArguments
      ) {
        const { payload, idempotencyKey = createId(), ...options } = request;
        const queue = yield* Effect.try({
          try: () => jobsMap.get(jobId),
          catch: (error) => new GetQueueError({ jobId, originalError: Option.fromNullable(error) }),
        }).pipe(
          Effect.andThen(Option.fromNullable),
          Effect.mapError(
            (error) => new GetQueueError({ jobId, originalError: Option.fromNullable(error) }),
          ),
        );

        const encodedPayload = yield* encodeJobPayload(jobId, payload).pipe(
          Effect.mapError(
            (error) => new AddJobError({ jobId, originalError: Option.fromNullable(error) }),
          ),
        );

        yield* Effect.logDebug(`Adding job ${jobId} to queue ${queue.name}`, {
          idempotencyKey,
          attempts: options.attempts ?? 1,
          delay: options.delay ?? 0,
        });

        const tx = yield* Effect.serviceOption(TransactionService);
        const traceContext = yield* currentTraceContext;
        const product = yield* FiberRef.get(CurrentProduct);
        const timestamp = yield* Clock.currentTimeMillis;

        yield* Effect.annotateCurrentSpan({
          "job.definition_id": jobId,
          "messaging.destination.name": queue.name,
          "messaging.message.id": `${jobId}-${idempotencyKey}`,
          "messaging.operation.name": "send",
          "messaging.system": "bullmq",
        });

        return yield* enqueueWithResilience({
          effect: Effect.tryPromise({
            try: () =>
              queue.add(
                `${jobId}-${idempotencyKey}`,
                {
                  payload: encodedPayload,
                  product,
                  timestamp,
                  id: createId(),
                  jobId,
                  ...(Option.isSome(traceContext) ? { traceContext: traceContext.value } : {}),
                  mutationId: tx._tag === "Some" ? tx.value.mutationID : undefined,
                },
                {
                  ...options,
                  jobId: `${jobId}-${idempotencyKey}`,
                  telemetry: { omitContext: true },
                },
              ),
            catch: (error) => new AddJobError({ jobId, originalError: Option.fromNullable(error) }),
          }),
          jobId,
        });
      });
      const scheduleJob = scheduleJobImplementation as (
        ...args: ScheduleJobArguments
      ) => ReturnType<typeof scheduleJobImplementation>;

      const finalServiceMembers = {
        getQueue: Effect.fn("backgroundJobs.getQueue")(function* (jobId: string) {
          return yield* Effect.try({
            try: () => jobsMap.get(jobId),
            catch: (error) =>
              new GetQueueError({ jobId, originalError: Option.fromNullable(error) }),
          }).pipe(
            Effect.andThen(Option.fromNullable),
            Effect.mapError(
              (error) => new GetQueueError({ jobId, originalError: Option.fromNullable(error) }),
            ),
          );
        }),
        listQueues: Effect.sync(() =>
          [...jobsMap.entries()].map(([jobId, queue]) => ({ jobId, queue })),
        ),
        scheduleJob: scheduleJob,
      };

      (scheduleJob as typeof scheduleJob & typeof finalServiceMembers).getQueue =
        finalServiceMembers.getQueue;
      (scheduleJob as typeof scheduleJob & typeof finalServiceMembers).listQueues =
        finalServiceMembers.listQueues;
      (scheduleJob as typeof scheduleJob & typeof finalServiceMembers).scheduleJob =
        finalServiceMembers.scheduleJob;

      return scheduleJob as typeof scheduleJob & typeof finalServiceMembers;
    }),
    dependencies: [RedisClientService.Default],
  },
) {}
