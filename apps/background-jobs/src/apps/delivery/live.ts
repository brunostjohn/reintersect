import {
  AppDeliveryTransport,
  AppDevRelayLive,
  AppHostedRoutesLive,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Layer } from "effect";
import { AppDeliveryDrainLive } from "#apps/delivery/drain";
import { AppDeliveryNotices } from "#apps/delivery/types";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

const AppDeliveryNoticesLive = Layer.effect(
  AppDeliveryNotices,
  Effect.gen(function* () {
    const backgroundJobs = yield* BackgroundJobs;

    return {
      deliveriesDisabled: ({ installId, reason, disabledAt }) =>
        backgroundJobs("send-app-deliveries-disabled-email", {
          payload: { installId, reason },
          idempotencyKey: `${installId}-${disabledAt.getTime()}`,
        }).pipe(
          logAndIgnoreFailure({
            label: "Scheduling the app deliveries disabled email failed",
            context: { installId },
          }),
        ),
    };
  }),
);

export const AppDeliveryLive = AppDeliveryDrainLive.pipe(
  Layer.provide(Layer.merge(AppDeliveryTransport.Default, AppDeliveryNoticesLive)),
  Layer.provide(Layer.merge(AppDevRelayLive, AppHostedRoutesLive)),
  Layer.catchAll((error) =>
    Layer.effectDiscard(Effect.logError("App delivery drain disabled at boot", { error })),
  ),
);
