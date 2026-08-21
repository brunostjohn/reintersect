import { Duration, Effect, Option, pipe, Schema } from "effect";
import { currentTraceContext, TraceContextSchema, traceContextLinks } from "#utils/traceContext";
import { RedisClientService } from "./redis";

const GENERATION_TRACE_TTL = Duration.hours(24);

const generationTraceKey = (streamId: string) => `reintersect::generation-trace::{${streamId}}`;

export const publishGenerationTrace = Effect.fn("generationTrace.publish")(function* (
  streamId: string,
) {
  const redis = yield* RedisClientService;
  const traceContext = yield* currentTraceContext;

  yield* Option.match(traceContext, {
    onNone: () => Effect.void,
    onSome: (context) =>
      redis
        .set(generationTraceKey(streamId), context, { expire: GENERATION_TRACE_TTL })
        .pipe(Effect.ignore),
  });
});

export const generationTraceLinks = Effect.fn("generationTrace.links")(function* (
  streamId: string,
) {
  const redis = yield* RedisClientService;

  const stored = yield* redis
    .get(generationTraceKey(streamId))
    .pipe(Effect.orElseSucceed(() => null));

  return pipe(
    Option.fromNullable(stored),
    Option.flatMap(Schema.decodeUnknownOption(Schema.parseJson(TraceContextSchema))),
    Option.match({ onNone: () => [], onSome: traceContextLinks }),
  );
});
