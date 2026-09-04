import type { Milestone } from "@reintersect/effect/schema";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { MarketingScheduling } from "./marketingScheduling";

export const MarketingSchedulerLive = Layer.effect(
  MarketingScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleActivation: Effect.fn("marketing.scheduleActivation")(
        (milestone: Milestone, userId: string) =>
          schedule("record-user-activation-in-marketing", {
            payload: { userId, milestone },
            idempotencyKey: `activation-${milestone}-${userId}`,
          }).pipe(
            logAndIgnoreFailure({
              label: "Failed to schedule activation marketing job",
              context: { userId, milestone },
            }),
          ),
      ),
    };
  }),
);
