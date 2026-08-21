import type { NotificationQueueData } from "#services/notificationWorker";
import { RedisClientService } from "@reintersect/effect/services";
import { type JobsOptions, Queue } from "bullmq";
import { Array, Effect, Option, Schema } from "effect";
import { CreateQueueError } from "#exports/errors/index";
import { currentJobTraceContext } from "#lib/jobs/traceContext";
import { createNotificationQueueOptions } from "#lib/notifications/jobOptions";

export class AddBulkError extends Schema.TaggedError<AddBulkError>()("AddBulkError", {
  originalError: Schema.Option(Schema.Any),
}) {}

interface AddBulkJobOptions {
  name: string;
  data: NotificationQueueData;
  opts: JobsOptions;
}

export class NotificationsOnWorker extends Effect.Service<NotificationsOnWorker>()(
  "@reintersect/worker/notificationsOnWorker",
  {
    dependencies: [RedisClientService.Default],
    effect: Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const queue = yield* Effect.try({
        try: () =>
          new Queue(
            "background-jobs#{notifications}",
            createNotificationQueueOptions(redis.getConnection),
          ),
        catch: (error) => new CreateQueueError({ originalError: Option.fromNullable(error) }),
      });

      return {
        addBulk: Effect.fn("notificationsOnWorker.addBulk")(function* (
          addBulkOptions: AddBulkJobOptions[],
        ) {
          const traceContext = yield* currentJobTraceContext;

          return yield* Effect.tryPromise({
            try: () =>
              queue.addBulk(
                Array.map(addBulkOptions, (job) => ({
                  ...job,
                  data: {
                    ...job.data,
                    ...(Option.isSome(traceContext) ? { traceContext: traceContext.value } : {}),
                  },
                  opts: { ...job.opts, telemetry: { omitContext: true } },
                })),
              ),
            catch: (error) => new AddBulkError({ originalError: Option.fromNullable(error) }),
          });
        }),
      };
    }),
  },
) {}
