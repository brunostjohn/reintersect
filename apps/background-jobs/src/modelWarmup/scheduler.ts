import type { WarmAccountPayload } from "./types";
import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { WarmupScheduling } from "./scheduling";

export const WarmupSchedulerLive = Layer.effect(
  WarmupScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleWarmAccount: Effect.fn("modelWarmup.scheduleWarmAccount")(function* (
        payload: WarmAccountPayload,
      ) {
        yield* schedule("warm-model-account", {
          payload,
          idempotencyKey: `${payload.authId}-${payload.dayLocal}`,
        });
      }),
    };
  }),
);
