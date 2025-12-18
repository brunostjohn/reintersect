import { Layer, Effect, Data } from "effect";
import { LoggerLayer } from "./log";
import { ResourceLayer } from "./resource";
import { BunContext, BunFileSystem } from "@effect/platform-bun";
import { LivePrismaLayer } from "./db";
import { RedisLayer } from "./redisService";
import { effectOpenTelemetry } from "./sentry";
import { MeilisearchService } from "./meilisearch";
import { isCuid } from "@paralleldrive/cuid2";
import { PosthogService } from "./posthog";

export class AssertionError extends Data.TaggedError("AssertionError")<{
  readonly message?: string;
}> {}

export const assert = Effect.fn("assert")(function* (
  condition: boolean,
  message: string = "Assertion failed"
) {
  if (!condition) {
    return yield* Effect.fail(new AssertionError({ message }));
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

const merged = Layer.merge(LoggerLayer, Layer.provide(ResourceLayer, BunContext.layer)).pipe(
  Layer.merge(
    Layer.provide(
      Layer.provide(LivePrismaLayer, BunContext.layer),
      Layer.provide(ResourceLayer, BunContext.layer)
    )
  ),
  Layer.merge(Layer.provide(RedisLayer, Layer.provide(ResourceLayer, BunContext.layer))),
  Layer.merge(BunContext.layer),
  Layer.merge(BunFileSystem.layer),
  Layer.merge(effectOpenTelemetry),
  Layer.merge(
    MeilisearchService.Default.pipe(Layer.provide(Layer.provide(ResourceLayer, BunContext.layer)))
  ),
  Layer.merge(
    PosthogService.Default.pipe(Layer.provide(Layer.provide(ResourceLayer, BunContext.layer)))
  )
);

export const MainLive = Layer.memoize(merged);
