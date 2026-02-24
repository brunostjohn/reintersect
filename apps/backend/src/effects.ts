import { DevTools, Reactivity } from "@effect/experimental";
import { BunFileSystem } from "@effect/platform-bun";
import { PrismaService } from "@reintersect/database";
import { DrizzleClientLive, DrizzleLive, Resend } from "@reintersect/effect-services";
import { type Effect, Layer, Logger, ManagedRuntime } from "effect";
import { dev } from "./dev";
import { LoggerLayer } from "./log";
import { effectOpenTelemetry } from "./sentry";
import { BackgroundJobs } from "./services/backgroundJobs";
import { MeilisearchService } from "./services/meilisearch";
import { Notifications } from "./services/notifications";
import { PosthogService } from "./services/posthog";
import { LivePrismaLayer } from "./services/prisma";
import { RedisClientService } from "./services/redis";
import { RedisKeyValueStoreLayer } from "./services/redisKeyValueStore";
import { S3Service } from "./services/s3";
import { Stripe } from "./services/stripe";
import { WaitTokens } from "./services/waitTokens";

export * from "./effectUtils";

export const MainLiveUnmemoized = Layer.mergeAll(
  dev ? DevTools.layer() : Layer.empty,
  effectOpenTelemetry,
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
