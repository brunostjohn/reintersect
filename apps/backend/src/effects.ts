import { DevTools, RateLimiter, Reactivity } from "@effect/experimental";
import { FetchHttpClient } from "@effect/platform";
import { BunFileSystem } from "@effect/platform-bun";
import { BackgroundJobs, Notifications } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  AttioService,
  Composio,
  DrizzleClientLive,
  DrizzleLive,
  GithubReferences,
  IntegrationsLive,
  LinearIssues,
  LivePrismaLayer,
  Loops,
  MarketingService,
  MeilisearchService,
  PosthogService,
  RecentActivity,
  RedisClientService,
  RedisKeyValueStoreLayer,
  Resend,
  ResumableStreams,
  S3Service,
  Stripe,
  UserModelCredentials,
  WaitTokens,
  WorkspaceIntegrationsLive,
} from "@reintersect/effect/services";
import { LoopsTestServiceLayer } from "@reintersect/effect/test";
import { effectDevTools } from "@reintersect/effect/utils";
import { ServerZero } from "@reintersect/zero/server";
// biome-ignore lint/correctness/noUnusedImports: used by ts to not freak the fuck out
import { Cause, Channel, type Effect, Layer, ManagedRuntime, Sink, Stream } from "effect";
// biome-ignore lint/correctness/noUnusedImports: used by ts to not freak the fuck out
import { NodeInspectSymbol } from "effect/Inspectable";
import { LoggerLayer } from "#log";
import { effectOpenTelemetry, SentryLayer } from "#sentry";
import { RateLimiterRedisLayer } from "#services/rateLimiter";

const AnalyticsLayer = AnalyticsService.Default.pipe(Layer.provide(PosthogService.Default));
const PrismaLayer = PrismaService.Default.pipe(Layer.provide(LivePrismaLayer));
const LoopsLayer = process.env.IN_PLAYWRIGHT ? LoopsTestServiceLayer : Loops.Default;
const MarketingLayer = MarketingService.DefaultWithoutDependencies.pipe(
  Layer.provide(Layer.mergeAll(AttioService.Default, LoopsLayer, PrismaLayer, S3Service.Default)),
);

const WorkspaceIntegrationsLayer = WorkspaceIntegrationsLive.pipe(
  Layer.provide(
    Layer.mergeAll(
      RedisClientService.Default,
      PrismaLayer,
      FetchHttpClient.layer,
      Composio.Default,
      AnalyticsLayer,
    ),
  ),
);

export const MainLiveUnmemoized = Layer.mergeAll(
  effectOpenTelemetry,
  effectDevTools && !process.env.IN_PLAYWRIGHT
    ? DevTools.layer().pipe(Layer.provide(effectOpenTelemetry))
    : Layer.empty,
  LoggerLayer,
  PrismaLayer,
  ServerZero.Default.pipe(Layer.provide(LivePrismaLayer)),
  MeilisearchService.Default,
  S3Service.Default,
  Stripe.Default,
  BunFileSystem.layer,
  RateLimiter.layer.pipe(Layer.provide(RateLimiterRedisLayer)),
  RedisClientService.Default,
  RedisKeyValueStoreLayer.pipe(Layer.provide(RedisClientService.Default)),
  RecentActivity.Default.pipe(Layer.provide(RedisClientService.Default)),
  WaitTokens.Default.pipe(Layer.provide(RedisClientService.Default)),
  Resend.Default,
  DrizzleLive.pipe(Layer.provide(DrizzleClientLive.pipe(Layer.provide(Reactivity.layer)))),
  SentryLayer,
  AnalyticsService.Default.pipe(Layer.provideMerge(PosthogService.Default)),
  LoopsLayer,
  AttioService.Default,
  MarketingLayer,
  UserModelCredentials.Live.pipe(
    Layer.provide(Layer.mergeAll(RedisClientService.Default, PrismaLayer, FetchHttpClient.layer)),
  ),
  ResumableStreams.Default,
  Composio.Default,
  IntegrationsLive.pipe(
    Layer.provide(
      Layer.mergeAll(
        RedisClientService.Default,
        PrismaLayer,
        FetchHttpClient.layer,
        Composio.Default,
        AnalyticsLayer,
      ),
    ),
  ),
  WorkspaceIntegrationsLayer,
  GithubReferences.Default.pipe(
    Layer.provide(Layer.mergeAll(PrismaLayer, WorkspaceIntegrationsLayer, FetchHttpClient.layer)),
  ),
  LinearIssues.Default.pipe(
    Layer.provide(Layer.mergeAll(PrismaLayer, WorkspaceIntegrationsLayer, FetchHttpClient.layer)),
  ),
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
