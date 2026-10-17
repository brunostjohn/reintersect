import type { PendingPushReceipt } from "@reintersect/effect/services";
import { createId } from "@paralleldrive/cuid2";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Queue } from "bullmq";
import { Clock, Duration, Effect, Option } from "effect";
import { AddJobError, CreateQueueError } from "#exports/errors/index";

export const CHECK_PUSH_RECEIPTS_JOB_ID = "check-push-receipts";

const PUSH_RECEIPT_CHECK_DELAY_MS = Duration.toMillis(Duration.minutes(15));

export class PushReceiptsQueue extends Effect.Service<PushReceiptsQueue>()(
  "@reintersect/worker/pushReceiptsQueue",
  {
    dependencies: [RedisClientService.Default],
    scoped: Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const queue = yield* Effect.acquireRelease(
        Effect.try({
          try: () =>
            new Queue(`background-jobs#job-{${CHECK_PUSH_RECEIPTS_JOB_ID}}`, {
              connection: redis.getConnection,
            }),
          catch: (error) => new CreateQueueError({ originalError: Option.fromNullable(error) }),
        }),
        (activeQueue) => Effect.promise(() => activeQueue.close()),
      );

      return {
        schedule: Effect.fn("pushReceiptsQueue.schedule")(function* (
          receipts: readonly PendingPushReceipt[],
        ) {
          if (receipts.length === 0) return;

          const id = createId();
          const timestamp = yield* Clock.currentTimeMillis;

          yield* Effect.tryPromise({
            try: () =>
              queue.add(
                `${CHECK_PUSH_RECEIPTS_JOB_ID}-${id}`,
                {
                  id,
                  jobId: CHECK_PUSH_RECEIPTS_JOB_ID,
                  payload: { receipts },
                  timestamp,
                },
                {
                  delay: PUSH_RECEIPT_CHECK_DELAY_MS,
                  jobId: `${CHECK_PUSH_RECEIPTS_JOB_ID}-${id}`,
                  telemetry: { omitContext: true },
                },
              ),
            catch: (error) =>
              new AddJobError({
                jobId: CHECK_PUSH_RECEIPTS_JOB_ID,
                originalError: Option.fromNullable(error),
              }),
          });

          yield* Effect.annotateCurrentSpan({ receiptCount: receipts.length });
        }),
      };
    }),
  },
) {}
