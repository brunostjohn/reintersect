import { Layer } from "effect";
import { LoggerLayer } from "./log";
import { Resource } from "./resource";
import { BunFileSystem } from "@effect/platform-bun";
// import { effectOpenTelemetry } from "./sentry";
import { S3Service, LivePrismaLayer, PosthogService, MeilisearchService } from "./services";

export * from "./effectUtils";

const merged = Layer.mergeAll(
  Resource.Default,
  LoggerLayer,
  LivePrismaLayer.pipe(Layer.provide(Resource.Default)),
  MeilisearchService.Default,
  PosthogService.Default,
  S3Service.Default,
  BunFileSystem.layer
  // effectOpenTelemetry
);

export const MainLive = Layer.memoize(merged);
