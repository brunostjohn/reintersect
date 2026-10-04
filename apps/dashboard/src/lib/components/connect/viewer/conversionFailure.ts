import type { ViewerStartFailure } from "./types";
import { Match, Option, pipe, Schema } from "effect";

const StartFailureEnvelope = Schema.Struct({
  _tag: Schema.Literal("EffectQueryFailure"),
  failure: Schema.Struct({ _tag: Schema.String }),
});

export const viewerStartFailure = (error: unknown) =>
  Option.match(
    pipe(
      Schema.decodeUnknownOption(StartFailureEnvelope)(error),
      Option.map(({ failure }) => failure._tag),
    ),
    {
      onNone: (): ViewerStartFailure => "failed",
      onSome: (tag) =>
        Match.value(tag).pipe(
          Match.when("ConnectLinkInvalidError", (): ViewerStartFailure => "invalid"),
          Match.when("ConnectConversionUnavailableError", (): ViewerStartFailure => "ended"),
          Match.when("RateLimitError", (): ViewerStartFailure => "rate_limited"),
          Match.orElse((): ViewerStartFailure => "failed"),
        ),
    },
  );
