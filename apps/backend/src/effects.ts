import { Layer, Effect, Data, Schema, Option } from "effect";
import { LoggerLayer } from "./log";
import { Resource } from "./resource";
import { BunFileSystem } from "@effect/platform-bun";
import { LivePrismaLayer } from "./db";
import { effectOpenTelemetry } from "./sentry";
import { MeilisearchService } from "./meilisearch";
import { isCuid } from "@paralleldrive/cuid2";
import { PosthogService } from "./posthog";

export class AssertionError extends Schema.TaggedError<AssertionError>("AssertionError")(
  "AssertionError",
  {
    message: Schema.Option(Schema.String),
  }
) {}

export const assert = Effect.fn("assert")(function* (
  condition: boolean,
  message: string = "Assertion failed"
) {
  if (!condition) {
    return yield* Effect.fail(new AssertionError({ message: Option.some(message) }));
  }
});

export class IdError extends Data.TaggedError("IdError")<{
  readonly message?: string;
}> {}

export const assertCuid = Effect.fn("assertCuid")(function* (id: string) {
  yield* assert(isCuid(id), "Invalid ID").pipe(
    Effect.mapError(() => new IdError({ message: "Invalid ID" }))
  );
});

const merged = Layer.mergeAll(
  Resource.Default,
  LoggerLayer,
  LivePrismaLayer.pipe(Layer.provide(Resource.Default)),
  MeilisearchService.Default,
  PosthogService.Default,
  BunFileSystem.layer,
  effectOpenTelemetry
);

export const MainLive = Layer.memoize(merged);
