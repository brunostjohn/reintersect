import type { OpenRouterClient } from "@effect/ai-openrouter";
import type { Resource } from "@effect/opentelemetry";
import type { FileSystem, KeyValueStore } from "@effect/platform";
import type { SqlError } from "@effect/sql";
import type {
  AttioError,
  ComposioError,
  LoopsError,
  RedisError,
  ResendError,
  ResumableStreamsError,
  S3Error,
  StripeError,
} from "@reintersect/effect/errors";
import { DevTools, Reactivity } from "@effect/experimental";
import { FetchHttpClient } from "@effect/platform";
import { BunFileSystem } from "@effect/platform-bun";
import * as OtelApi from "@opentelemetry/api";
import { PrismaService } from "@reintersect/database";
import {
  AiObservability,
  AttioService,
  Composio,
  log as createLog,
  type Drizzle,
  DrizzleClientLive,
  DrizzleLive,
  getLoggerLayer,
  type Integrations,
  IntegrationsLive,
  LivePrismaLayer,
  Loops,
  MarketingService,
  MeilisearchService,
  PosthogService,
  RedisClientService,
  RedisKeyValueStoreLayer,
  Resend,
  ResumableStreams,
  S3Service,
  Stripe,
  UserModelCredentials,
  WaitTokens,
  WebPush,
  type WorkspaceIntegrations,
  WorkspaceIntegrationsLive,
} from "@reintersect/effect/services";
import { LoopsTestServiceLayer } from "@reintersect/effect/test";
import { effectDevTools } from "@reintersect/effect/utils";
import { type ConfigError, Layer, type Scope } from "effect";
import { OpenRouterLive } from "#ai";
import { env } from "#env";
import { effectOpenTelemetry, SentryLayer } from "#instrument";
import { ReintersectSearch } from "#services/reintersectSearch/index";

const log = createLog(env.AXIOM_DATASET, env.AXIOM_TOKEN, () => {
  const spanContext = OtelApi.trace.getActiveSpan()?.spanContext();

  return spanContext ? { span_id: spanContext.spanId, trace_id: spanContext.traceId } : {};
});
const PrismaLayer = PrismaService.Default.pipe(Layer.provide(LivePrismaLayer));
const MeilisearchLayer = MeilisearchService.Default;
const LoopsLayer = process.env.IN_PLAYWRIGHT ? LoopsTestServiceLayer : Loops.Default;
const ReintersectSearchLayer = ReintersectSearch.DefaultWithoutDependencies.pipe(
  Layer.provide(Layer.mergeAll(MeilisearchLayer, PrismaLayer)),
);
const MarketingLayer = MarketingService.DefaultWithoutDependencies.pipe(
  Layer.provide(Layer.mergeAll(AttioService.Default, LoopsLayer, PrismaLayer, S3Service.Default)),
);

export const MainLive: Layer.Layer<
  | Resource.Resource
  | PrismaService
  | ReintersectSearch
  | MeilisearchService
  | PosthogService
  | AiObservability
  | S3Service
  | Stripe
  | FileSystem.FileSystem
  | RedisClientService
  | KeyValueStore.KeyValueStore
  | WaitTokens
  | Resend
  | Drizzle
  | Loops
  | AttioService
  | MarketingService
  | WebPush
  | UserModelCredentials.UserModelCredentialsProvider
  | ResumableStreams
  | Composio
  | Integrations
  | WorkspaceIntegrations
  | OpenRouterClient.OpenRouterClient,
  | ConfigError.ConfigError
  | StripeError
  | ResendError
  | SqlError.SqlError
  | LoopsError
  | AttioError
  | RedisError
  | S3Error
  | ResumableStreamsError
  | ComposioError,
  Scope.Scope
> = Layer.mergeAll(
  effectOpenTelemetry,
  effectDevTools && !process.env.IN_PLAYWRIGHT
    ? DevTools.layer().pipe(Layer.provide(effectOpenTelemetry))
    : Layer.empty,
  getLoggerLayer(log),
  PrismaLayer,
  MeilisearchLayer,
  ReintersectSearchLayer,
  PosthogService.Default,
  AiObservability.Default.pipe(Layer.provide(PosthogService.Default)),
  S3Service.Default,
  Stripe.Default,
  BunFileSystem.layer,
  RedisClientService.Default,
  RedisKeyValueStoreLayer.pipe(Layer.provide(RedisClientService.Default)),
  WaitTokens.Default.pipe(Layer.provide(RedisClientService.Default)),
  Resend.Default,
  DrizzleLive.pipe(Layer.provide(DrizzleClientLive.pipe(Layer.provide(Reactivity.layer)))),
  SentryLayer,
  MarketingLayer,
  LoopsLayer,
  AttioService.Default,
  WebPush.Default,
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
      ),
    ),
  ),
  WorkspaceIntegrationsLive.pipe(
    Layer.provide(
      Layer.mergeAll(
        RedisClientService.Default,
        PrismaLayer,
        FetchHttpClient.layer,
        Composio.Default,
      ),
    ),
  ),
  OpenRouterLive,
);

export type LayersProvidedByMainLive = Layer.Layer.Success<typeof MainLive>;
