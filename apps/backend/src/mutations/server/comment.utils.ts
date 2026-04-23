import { BackgroundJobs } from "@reintersect/background-jobs";
import { Duration, Effect } from "effect";

interface ScheduleTopCommentersRecomputationOptions {
  delay?: Duration.Duration;
  triggerNow?: boolean;
}

export const scheduleTopCommentersRecomputation = Effect.fn("scheduleTopCommentersRecomputation")(
  function* (
    postId: string,
    { delay = Duration.minutes(1), triggerNow = false }: ScheduleTopCommentersRecomputationOptions,
  ) {
    const schedule = yield* BackgroundJobs;

    if (triggerNow) {
      return yield* schedule("recompute-top-commenters", {
        payload: { postId },
        idempotencyKey: `recompute-top-commenters-now-${postId}-${Date.now()}`,
        delay: Duration.toMillis(Duration.seconds(1)),
      });
    }

    return yield* schedule("recompute-top-commenters", {
      payload: { postId },
      idempotencyKey: `recompute-top-commenters-debounced-${postId}`,
      delay: Duration.toMillis(delay),
    });
  },
);
