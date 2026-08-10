import { BackgroundJobs } from "@reintersect/background-jobs";
import { defer } from "@reintersect/effect/utils";
import { Duration, Effect } from "effect";

interface ScheduleTopCommentersRecomputationOptions {
  delay?: Duration.Duration;
  idempotencyKey?: string;
  triggerNow?: boolean;
}

export const scheduleTopCommentersRecomputation = Effect.fn("scheduleTopCommentersRecomputation")(
  function* (
    postId: string,
    {
      delay = Duration.minutes(1),
      idempotencyKey,
      triggerNow = false,
    }: ScheduleTopCommentersRecomputationOptions,
  ) {
    const schedule = yield* BackgroundJobs;

    return yield* Effect.if(triggerNow, {
      onFalse: () => {
        const delayMs = Duration.toMillis(delay);

        return defer(
          schedule("recompute-top-commenters", {
            payload: { postId },
            delay: delayMs,
            deduplication: {
              id: `top-commenters:${postId}`,
              ttl: Math.max(1, Math.floor(delayMs * 0.9)),
              extend: true,
              replace: true,
            },
          }),
        );
      },
      onTrue: () =>
        defer(
          schedule("recompute-top-commenters", {
            payload: { postId },
            idempotencyKey:
              idempotencyKey ?? `recompute-top-commenters-now-${postId}-${Date.now()}`,
          }),
        ),
    });
  },
);
