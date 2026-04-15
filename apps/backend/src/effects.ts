import { DevTools, RateLimiter, Reactivity } from "@effect/experimental";
import { BunFileSystem } from "@effect/platform-bun";
import { BackgroundJobs, Notifications } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { DrizzleClientLive, DrizzleLive, Resend } from "@reintersect/effect";
import {
  LivePrismaLayer,
  MeilisearchService,
  PosthogService,
  RedisClientService,
  RedisKeyValueStoreLayer,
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
import { layerStoreRedis } from "@/services/rateLimiter";

export const MainLiveUnmemoized = Layer.mergeAll(
  dev && !process.env.IN_PLAYWRIGHT ? DevTools.layer() : Layer.empty,
  effectOpenTelemetry,
  dev ? Logger.pretty : LoggerLayer,
  PrismaService.Default.pipe(Layer.provide(LivePrismaLayer)),
  MeilisearchService.Default,
  PosthogService.Default,
  S3Service.Default,
  Stripe.Default,
  BunFileSystem.layer,
  RateLimiter.layer.pipe(
    Layer.provide(layerStoreRedis.pipe(Layer.provide(RedisClientService.Default))),
  ),
  RedisClientService.Default,
  RedisKeyValueStoreLayer.pipe(Layer.provide(RedisClientService.Default)),
  WaitTokens.Default.pipe(Layer.provide(RedisClientService.Default)),
  Resend.Default,
  DrizzleLive.pipe(Layer.provide(DrizzleClientLive.pipe(Layer.provide(Reactivity.layer)))),
  SentryLayer,
);

const RuntimeLive = MainLiveUnmemoized.pipe(
  Layer.merge(BackgroundJobs.Default),
  Layer.merge(Notifications.Default),
  Layer.provide(Layer.scope),
);

export const ReintersectRuntime = ManagedRuntime.make(RuntimeLive);

process.on("beforeExit", async () => {
  await ReintersectRuntime.dispose();
});

type ExtractLayers<T> = T extends Layer.Layer<infer U, infer V, infer W> ? U : never;
export type LayersProvidedByMainLiveUnmemoized = ExtractLayers<typeof MainLiveUnmemoized>;

export const MainLive = Layer.memoize(
  MainLiveUnmemoized.pipe(Layer.merge(BackgroundJobs.Default), Layer.merge(Notifications.Default)),
);

type ExtractLayersFromEffect<T> = T extends Effect.Effect<infer U, infer V, infer W> ? U : never;
export type LayersProvidedByMainLive = ExtractLayers<ExtractLayersFromEffect<typeof MainLive>>;
