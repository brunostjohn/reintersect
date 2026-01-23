import { Layer, ManagedRuntime, Effect } from "effect";
import { LoggerLayer } from "./log";
import { Resource } from "./resource";
import { BunFileSystem } from "@effect/platform-bun";
import { effectOpenTelemetry } from "./sentry";
import { DevTools } from "@effect/experimental";
import {
  S3Service,
  LivePrismaLayer,
  PosthogService,
  MeilisearchService,
  RedisClientService,
  RedisKeyValueStoreLayer,
  BackgroundJobs,
  WaitTokens,
  Notifications,
  Stripe,
} from "./services";
import { PrismaService } from "@reintersect/database";
import { dev } from "./dev";

export * from "./effectUtils";

export const MainLiveUnmemoized = Layer.mergeAll(
  dev ? DevTools.layer() : Layer.empty,
  effectOpenTelemetry,
  Resource.Default,
  LoggerLayer,
  PrismaService.Default.pipe(Layer.provide(LivePrismaLayer.pipe(Layer.provide(Resource.Default)))),
  MeilisearchService.Default,
  PosthogService.Default,
  S3Service.Default,
  Stripe.Default,
  BunFileSystem.layer,
  RedisClientService.Default,
  RedisKeyValueStoreLayer.pipe(Layer.provide(RedisClientService.Default)),
  WaitTokens.Default.pipe(Layer.provide(RedisClientService.Default))
);

export const ReintersectRuntime = ManagedRuntime.make(
  MainLiveUnmemoized.pipe(Layer.merge(BackgroundJobs.Default), Layer.merge(Notifications.Default))
);

process.on("beforeExit", async () => {
  await ReintersectRuntime.dispose();
});

type ExtractLayers<T> = T extends Layer.Layer<infer U, infer V, infer W> ? U : never;
export type LayersProvidedByMainLiveUnmemoized = ExtractLayers<typeof MainLiveUnmemoized>;

export const MainLive = Layer.memoize(
  MainLiveUnmemoized.pipe(Layer.merge(BackgroundJobs.Default), Layer.merge(Notifications.Default))
);

type ExtractLayersFromEffect<T> = T extends Effect.Effect<infer U, infer V, infer W> ? U : never;
export type LayersProvidedByMainLive = ExtractLayers<ExtractLayersFromEffect<typeof MainLive>>;
