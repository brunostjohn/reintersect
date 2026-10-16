import type { DeliveryView } from "#cli/ui/types";
import type { CliLocalAppError } from "./errors";
import type { LocalRequest, LocalResponse } from "./localApp";
import {
  APP_DEV_RELAY_MAX_BODY_BYTES,
  type AppDevRelayDeliveryFrame,
  type AppDevRelayResponseFrame,
} from "@reintersect/api/apps";
import { Array, Clock, Effect, Option, Record, Schema } from "effect";

const HOP_BY_HOP_HEADERS = ["connection", "content-length", "keep-alive", "transfer-encoding"];

const DeliveryTypeSchema = Schema.parseJson(Schema.Struct({ type: Schema.String }));

const textEncoder = new TextEncoder();

const BAD_GATEWAY: LocalResponse = { status: 502, headers: {}, body: "" };

const deliveryTypeOf = (body: string) =>
  Option.match(Schema.decodeUnknownOption(DeliveryTypeSchema)(body), {
    onNone: () => "delivery",
    onSome: ({ type }) => type,
  });

const withinLimit = (response: LocalResponse) =>
  textEncoder.encode(response.body).length <= APP_DEV_RELAY_MAX_BODY_BYTES ? response : BAD_GATEWAY;

const relayHeaders = (headers: Readonly<Record<string, string>>) =>
  Record.filter(headers, (_, name) => !Array.contains(HOP_BY_HOP_HEADERS, name.toLowerCase()));

export const relayResponseFrame = Effect.fn("cli.relay.respond")(function* (
  frame: AppDevRelayDeliveryFrame,
  replay: (request: LocalRequest) => Effect.Effect<LocalResponse, CliLocalAppError>,
) {
  const startedAt = yield* Clock.currentTimeMillis;
  const type = deliveryTypeOf(frame.request.body);
  const outcome = yield* replay(frame.request).pipe(
    Effect.map((response) => ({ response: withinLimit(response), failure: undefined })),
    Effect.catchTag("CliLocalAppError", ({ detail }) =>
      Effect.succeed({ response: BAD_GATEWAY, failure: detail }),
    ),
  );
  const finishedAt = yield* Clock.currentTimeMillis;

  return {
    frame: {
      kind: "response",
      deliveryId: frame.deliveryId,
      status: outcome.response.status,
      headers: relayHeaders(outcome.response.headers),
      body: outcome.response.body,
    } satisfies AppDevRelayResponseFrame,
    delivery: {
      type,
      status: outcome.response.status,
      durationMs: finishedAt - startedAt,
      ...(outcome.failure === undefined ? {} : { failure: outcome.failure }),
    } satisfies DeliveryView,
  };
});
