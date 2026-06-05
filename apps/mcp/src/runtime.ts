import { DevTools, Reactivity } from "@effect/experimental";
import { BunFileSystem } from "@effect/platform-bun";
import { BackgroundJobs, Notifications } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  AttioService,
  DrizzleClientLive,
  DrizzleLive,
  LivePrismaLayer,
  Loops,
  MarketingService,
  MeilisearchService,
  PosthogService,
  RedisClientService,
  RedisKeyValueStoreLayer,
  Resend,
  S3Service,
  Stripe,
  WaitTokens,
} from "@reintersect/effect/services";
import { dev } from "@reintersect/effect/utils";
// biome-ignore lint/correctness/noUnusedImports: used by ts to not freak the fuck out
import { Cause, Channel, type Effect, Layer, Logger, ManagedRuntime, Sink, Stream } from "effect";
// biome-ignore lint/correctness/noUnusedImports: used by ts to not freak the fuck out
import { NodeInspectSymbol } from "effect/Inspectable";
import { LoggerLayer } from "@/log";
import { effectOpenTelemetry, SentryLayer } from "@/sentry";

export const MainLive = Layer.mergeAll(
  effectOpenTelemetry,
  dev && !process.env.IN_PLAYWRIGHT
    ? DevTools.layer().pipe(Layer.provide(effectOpenTelemetry))
    : Layer.empty,
  dev ? Logger.pretty : LoggerLayer,
  PrismaService.Default.pipe(Layer.provide(LivePrismaLayer)),
  MeilisearchService.Default,
  PosthogService.Default,
  S3Service.Default,
  Stripe.Default,
  BunFileSystem.layer,
  RedisClientService.Default,
  RedisKeyValueStoreLayer.pipe(Layer.provide(RedisClientService.Default)),
  WaitTokens.Default.pipe(Layer.provide(RedisClientService.Default)),
  Resend.Default,
  DrizzleLive.pipe(Layer.provide(DrizzleClientLive.pipe(Layer.provide(Reactivity.layer)))),
  SentryLayer,
  Loops.Default,
  AttioService.Default,
  MarketingService.Default.pipe(Layer.provide(LivePrismaLayer)),
);

const RuntimeLive = MainLive.pipe(
  Layer.merge(BackgroundJobs.Default),
  Layer.merge(Notifications.Default),
  Layer.provide(Layer.scope),
);

export type LayersProvidedByRuntimeLive = Layer.Layer.Success<typeof RuntimeLive>;

export const ReintersectRuntime = ManagedRuntime.make(RuntimeLive);

process.on("beforeExit", async () => {
  await ReintersectRuntime.dispose();
});
