import { HttpApiBuilder } from "@effect/platform";
import { LiveKit } from "@reintersect/effect/services";
import { Effect } from "effect";
import { Api } from "#api";
import { deliverLiveKitEvent } from "./webhookDispatch";

const accepted = { status: "ok" } as const;

export const LiveKitWebhookApiLive = HttpApiBuilder.group(Api, "LiveKitWebhook", (handlers) =>
  handlers.handle(
    "livekitWebhook",
    Effect.fn("calls.webhook.livekit")(function* () {
      const liveKit = yield* LiveKit;

      const event = yield* liveKit.verifyWebhook;

      yield* deliverLiveKitEvent(event);

      return accepted;
    }),
  ),
);
