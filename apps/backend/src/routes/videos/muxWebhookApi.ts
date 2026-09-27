import { HttpApiBuilder } from "@effect/platform";
import { Mux } from "@reintersect/effect/services";
import { Effect } from "effect";
import { Api } from "#api";
import { deliverMuxEvent } from "./webhookDelivery";

export const MuxWebhookApiLive = HttpApiBuilder.group(Api, "MuxWebhook", (handlers) =>
  handlers.handle("muxWebhook", () => Mux.verifyWebhook.pipe(Effect.flatMap(deliverMuxEvent))),
);
