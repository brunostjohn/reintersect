import type { NotificationQueueData } from "#services/notificationWorker";
import { CurrentProduct } from "@reintersect/effect/product";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { currentTraceContext } from "@reintersect/effect/utils";
import { type JobsOptions, Queue } from "bullmq";
import { Array, Effect, FiberRef, Option, Schema } from "effect";
import { CreateQueueError } from "#exports/errors/index";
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
          const traceContext = yield* currentTraceContext;
          const product = yield* FiberRef.get(CurrentProduct);

          return yield* Effect.tryPromise({
            try: () =>
              queue.addBulk(
                Array.map(addBulkOptions, (job) => ({
                  ...job,
                  data: {
                    ...job.data,
                    product,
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
