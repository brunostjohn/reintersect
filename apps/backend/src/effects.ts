import { Layer } from "effect";
import { LoggerLayer } from "./log";
import { ResourceLayer } from "./resource";
import { BunContext, BunFileSystem } from "@effect/platform-bun";
import { LivePrismaLayer } from "./db";
import { RedisLayer } from "./redisService";
import { effectOpenTelemetry } from "./sentry";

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
  Layer.merge(effectOpenTelemetry)
);

export const MainLive = Layer.memoize(merged);
