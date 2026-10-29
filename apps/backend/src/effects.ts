import { DevTools, RateLimiter, Reactivity } from "@effect/experimental";
import { FetchHttpClient } from "@effect/platform";
import { BunFileSystem } from "@effect/platform-bun";
import {
  BackgroundJobs,
  CallSchedulerLive,
  CallSideEffectsLive,
  IntegrationBlocksLayer,
  Notifications,
} from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  AppSecretsEncryption,
  AttioService,
  Composio,
  DrizzleClientLive,
  DrizzleLive,
  IntegrationsLive,
  LiveKit,
  LivePrismaLayer,
  Loops,
  MarketingService,
  MeilisearchService,
  Mux,
  Persons,
  PosthogService,
  RecentActivity,
  RedisClientService,
  RedisKeyValueStoreLayer,
  Resend,
  ResumableStreams,
  S3Service,
  SpeakerDiarizationLive,
  Stripe,
  UserModelCredentials,
  Voiceprints,
  WaitTokens,
} from "@reintersect/effect/services";
import { LoopsTestServiceLayer } from "@reintersect/effect/test";
import { effectDevTools } from "@reintersect/effect/utils";
import { ServerZero, ServerZeroDatabaseLive } from "@reintersect/zero/server";
// biome-ignore lint/correctness/noUnusedImports: used by ts to not freak the fuck out
import { Cause, Channel, type Effect, Layer, ManagedRuntime, Sink, Stream } from "effect";
// biome-ignore lint/correctness/noUnusedImports: used by ts to not freak the fuck out
import { NodeInspectSymbol } from "effect/Inspectable";
import { CircleChatLayer } from "#circleChat/layer";
import { LoggerLayer } from "#log";
import { StoryMutationsLive } from "#mutations/server/stories/layer";
import {
  ConnectorResourcesLayer,
  GithubReferencesLayer,
  LinearIssuesLayer,
  WorkspaceIntegrationsLayer,
} from "#referenceLayers";
import { effectOpenTelemetry, SentryLayer } from "#sentry";
import { RateLimiterRedisLayer } from "#services/rateLimiter";

const AnalyticsLayer = AnalyticsService.Default.pipe(Layer.provide(PosthogService.Default));
const PrismaLayer = PrismaService.Default.pipe(Layer.provide(LivePrismaLayer));
const LoopsLayer = process.env.IN_PLAYWRIGHT ? LoopsTestServiceLayer : Loops.Default;
const VoiceIdentityLayer = Layer.mergeAll(Persons.Default, Voiceprints.Default).pipe(
  Layer.provide(PrismaLayer),
);
const MarketingLayer = MarketingService.DefaultWithoutDependencies.pipe(
  Layer.provide(Layer.mergeAll(AttioService.Default, LoopsLayer, PrismaLayer, S3Service.Default)),
);

export const MainLiveUnmemoized = Layer.mergeAll(
  effectOpenTelemetry,
  effectDevTools && !process.env.IN_PLAYWRIGHT
    ? DevTools.layer().pipe(Layer.provide(effectOpenTelemetry))
    : Layer.empty,
  LoggerLayer,
  PrismaLayer,
  ServerZero.Default.pipe(Layer.provide(ServerZeroDatabaseLive)),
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
  LiveKit.Default,
  SpeakerDiarizationLive.pipe(Layer.provide(FetchHttpClient.layer)),
  Mux.Default,
  DrizzleLive.pipe(Layer.provide(DrizzleClientLive.pipe(Layer.provide(Reactivity.layer)))),
  SentryLayer,
  AnalyticsService.Default.pipe(Layer.provideMerge(PosthogService.Default)),
  LoopsLayer,
  AttioService.Default,
  MarketingLayer,
  VoiceIdentityLayer,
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
  GithubReferencesLayer,
  LinearIssuesLayer,
  ConnectorResourcesLayer,
  IntegrationBlocksLayer,
).pipe(Layer.provideMerge(AppSecretsEncryption.Default));

const CallSideEffectsLayer = CallSideEffectsLive.pipe(
  Layer.provideMerge(CallSchedulerLive),
  Layer.provide(Layer.mergeAll(BackgroundJobs.Default, Notifications.Default)),
);

const RuntimeLive = MainLiveUnmemoized.pipe(
  Layer.merge(BackgroundJobs.Default),
  Layer.merge(Notifications.Default),
  Layer.merge(CallSideEffectsLayer),
  Layer.merge(CircleChatLayer),
  Layer.merge(StoryMutationsLive),
  Layer.provide(Layer.scope),
);

export const ReintersectRuntime = ManagedRuntime.make(RuntimeLive);

process.on("beforeExit", async () => {
  await ReintersectRuntime.dispose();
});

type ExtractLayers<T> = T extends Layer.Layer<infer U, infer V, infer W> ? U : never;
export type LayersProvidedByMainLiveUnmemoized = ExtractLayers<typeof MainLiveUnmemoized>;

export const MainLive = Layer.memoize(
  MainLiveUnmemoized.pipe(
    Layer.merge(BackgroundJobs.Default),
    Layer.merge(Notifications.Default),
    Layer.merge(CallSideEffectsLayer),
    Layer.merge(CircleChatLayer),
    Layer.merge(StoryMutationsLive),
  ),
);

type ExtractLayersFromEffect<T> = T extends Effect.Effect<infer U, infer V, infer W> ? U : never;
export type LayersProvidedByMainLive = ExtractLayers<ExtractLayersFromEffect<typeof MainLive>>;
