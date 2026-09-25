import type { StreamBodyInput } from "#appStreams/types";
import { Effect, Match, Option, pipe, Schema, String } from "effect";
import { AppStreamInvalidPayloadError } from "#appStreams/errors";
import { decodeReintersectStreamEvent } from "./reintersect";
import { decodeSlackStreamEvent, isSlackPayload } from "./slack";

const parseJson = (text: string) =>
  Schema.decodeUnknown(Schema.parseJson())(text).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(new AppStreamInvalidPayloadError({ reason: "invalid-json" })),
    ),
  );

export const parseStreamBody = Effect.fn("appStreams.parseBody")(function* ({
  contentType,
  bytes,
}: StreamBodyInput) {
  const text = new TextDecoder().decode(bytes);
  const mediaType = pipe(contentType, String.split(";"), ([type]) => type.trim().toLowerCase());

  return yield* Match.value(mediaType).pipe(
    Match.when("application/json", () => parseJson(text)),
    Match.when("application/x-www-form-urlencoded", () =>
      pipe(
        Option.fromNullable(new URLSearchParams(text).get("payload")),
        Option.match({
          onNone: () =>
            Effect.fail(new AppStreamInvalidPayloadError({ reason: "unrecognized-payload" })),
          onSome: parseJson,
        }),
      ),
    ),
    Match.orElse(() =>
      Effect.fail(new AppStreamInvalidPayloadError({ reason: "unsupported-content-type" })),
    ),
  );
});

export const decodeStreamEvent = (json: unknown) =>
  decodeReintersectStreamEvent(json).pipe(
    Effect.catchTag("AppStreamInvalidPayloadError", (error) =>
      Effect.if(isSlackPayload(json), {
        onTrue: () => decodeSlackStreamEvent(json),
        onFalse: () => Effect.fail(error),
      }),
    ),
  );
