import { ReintersectStreamEventPayloadSchema } from "@reintersect/api";
import { Effect, Option, Schema } from "effect";
import { AppStreamInvalidPayloadError } from "#appStreams/errors";
import { type AppStreamEvent, AppStreamEventBody } from "#appStreams/types";

export const decodeReintersectStreamEvent = Effect.fn("appStreams.decodeReintersect")(function* (
  json: unknown,
) {
  const payload = yield* Schema.decodeUnknown(ReintersectStreamEventPayloadSchema)(json).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(new AppStreamInvalidPayloadError({ reason: "unrecognized-payload" })),
    ),
  );
  const body = Option.match(Option.fromNullable(payload.document), {
    onNone: () => AppStreamEventBody.Markdown({ markdown: payload.body ?? "" }),
    onSome: (document) => AppStreamEventBody.Document({ document }),
  });

  return {
    source: "reintersect",
    title: Option.fromNullable(payload.title),
    body,
    threadKey: Option.fromNullable(payload.thread_key),
    persona: {
      displayName: Option.fromNullable(payload.name),
      avatarUrl: Option.fromNullable(payload.avatar_url),
    },
    idempotencyKey: Option.fromNullable(payload.idempotency_key),
  } satisfies AppStreamEvent;
});
