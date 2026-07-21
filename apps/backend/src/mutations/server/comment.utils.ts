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
      onFalse: () =>
        defer(
          schedule("recompute-top-commenters", {
            payload: { postId },
            idempotencyKey: `recompute-top-commenters-debounced-${postId}`,
            delay: Duration.toMillis(delay),
          }),
        ),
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
