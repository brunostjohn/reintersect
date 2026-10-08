import type { WaitlistStreamEvent } from "@reintersect/effect/workspaceAccess";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { WaitlistStreamScheduling } from "./waitlistStreamScheduling";

export const WaitlistStreamSchedulerLive = Layer.effect(
  WaitlistStreamScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleEvent: Effect.fn("waitlistStream.scheduleEvent")(
        (payload: WaitlistStreamEvent, idempotencyKey: string) =>
          schedule("post-waitlist-stream-event", { payload, idempotencyKey }).pipe(
            logAndIgnoreFailure({
              label: "Failed to schedule a waitlist stream event",
              context: { waitlistId: payload.waitlistId, event: payload.event._tag },
            }),
          ),
      ),
    };
  }),
);
