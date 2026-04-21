import { BackgroundJobs } from "@reintersect/background-jobs";
import { Effect } from "effect";

interface ScheduleTopCommentersRecomputationOptions {
  delay?: number;
  triggerNow?: boolean;
}

export const scheduleTopCommentersRecomputation = Effect.fn("scheduleTopCommentersRecomputation")(
  function* (postId: string, options: ScheduleTopCommentersRecomputationOptions) {
    const { delay = 60_000, triggerNow = false } = options;
    const schedule = yield* BackgroundJobs;

    if (triggerNow) {
      return yield* schedule("recompute-top-commenters", {
        payload: { postId },
        idempotencyKey: `recompute-top-commenters-now-${postId}-${Date.now()}`,
      });
    }

    return yield* schedule("recompute-top-commenters", {
      payload: { postId },
      idempotencyKey: `recompute-top-commenters-debounced-${postId}`,
      delay,
    });
  },
);
