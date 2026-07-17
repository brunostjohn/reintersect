import "@/sentry";

import { DevTools, RateLimiter, Reactivity } from "@effect/experimental";
import { FetchHttpClient, HttpApiScalar, HttpLayerRouter } from "@effect/platform";
import { BunFileSystem, BunHttpServer, BunRuntime } from "@effect/platform-bun";
import { BackgroundJobs, Notifications } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database/effect";
import {
  AnalyticsService,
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
import { LoopsTestServiceLayer } from "@reintersect/effect/test";
import { dev } from "@reintersect/effect/utils";
import { captureException } from "@sentry/bun";
import { Effect, Layer, Logger, LogLevel } from "effect";
import { Api } from "@/api";
import { LoggerLayer } from "@/log";
import { AuthRpcMiddlewareLive, OrgRpcMiddlewareLive, PaidRpcMiddlewareLive } from "@/middleware";
import {
  AssetApiLive,
  AuthOAuthAuthorizationServer,
  AuthOAuthProtectedResource,
  BetterAuth,
  FileApiLive,
  Health,
  InviteApiLive,
  InviteRPCLive,
  MemberApiLive,
  MemberRPCLive,
  NotificationRPCLive,
  OAuthAuthorizationServer,
  OAuthProtectedResource,
  OnboardingApiLive,
  OrganisationApiLive,
  OrganisationRPCLive,
  PosthogProxy,
  RealtimeActivityRPCLive,
  Rivet,
  RivetRoot,
  SentryProxy,
  TeamApiLive,
  UserApiLive,
  WorkspaceApiLive,
  WorkspaceRPCLive,
  ZeroApiLive,
} from "@/routes";
import { AllRPCs } from "@/rpc";
import { effectOpenTelemetry } from "@/sentry";
import { BetterAuth as BetterAuthService, Zero } from "@/services";
import { RateLimiterRedisLayer } from "@/services/rateLimiter";
import { RealtimeActivityService } from "@/services/realtimeActivity";
import { RealtimeActivityAccessCache } from "@/services/realtimeActivityAccessCache";

export type { Auth } from "@/auth";
export { ac } from "@/auth/acl";

const RPCLayer = AllRPCs.pipe(
  Layer.provide(
    Layer.mergeAll(
      WorkspaceRPCLive,
      InviteRPCLive,
      MemberRPCLive,
      OrganisationRPCLive,
      NotificationRPCLive,
      RealtimeActivityRPCLive,
      AuthRpcMiddlewareLive,
      OrgRpcMiddlewareLive,
      PaidRpcMiddlewareLive,
    ),
  ),
);

const HttpApiRoutes = HttpLayerRouter.addHttpApi(Api, {
  openapiPath: dev ? "/docs/openapi.json" : undefined,
}).pipe(
  Layer.provide(
    Layer.mergeAll(
      AssetApiLive,
      FileApiLive,
      MemberApiLive,
      OnboardingApiLive,
      OrganisationApiLive,
      TeamApiLive,
      WorkspaceApiLive,
      ZeroApiLive,
      UserApiLive,
      InviteApiLive,
    ),
  ),
);

const DocsRoute = dev
  ? HttpApiScalar.layerHttpLayerRouter({
      api: Api,
      path: "/docs",
    })
  : Layer.empty;

const AdditionalRoutes = HttpLayerRouter.addAll([
  BetterAuth,
  OAuthAuthorizationServer,
  AuthOAuthAuthorizationServer,
  AuthOAuthProtectedResource,
  OAuthProtectedResource,
  Rivet,
  RivetRoot,
  Health,
  PosthogProxy,
  SentryProxy,
]);

const devAllowedOrigin = (origin: string) => {
  try {
    const url = new URL(origin);
    if (url.protocol !== "http:") return false;
    if (url.hostname === "localhost") return ["5173", "5177", "4000"].includes(url.port);

    return /^(10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|192\.168\.\d+\.\d+)$/.test(
      url.hostname,
    );
  } catch {
    return false;
  }
};

const productionAllowedOrigin = (origin: string) =>
  /(.*\.reintersect\.com$)|(app:\/\/.*)/.test(origin);

const PrismaLayer = PrismaService.Default.pipe(Layer.provide(LivePrismaLayer));
const LoopsLayer = process.env.IN_PLAYWRIGHT ? LoopsTestServiceLayer : Loops.Default;
const MarketingLayer = MarketingService.DefaultWithoutDependencies.pipe(
  Layer.provide(Layer.mergeAll(AttioService.Default, LoopsLayer, PrismaLayer, S3Service.Default)),
);

const AllRoutes = Layer.mergeAll(HttpApiRoutes, DocsRoute, AdditionalRoutes, RPCLayer).pipe(
  Layer.provide(
    HttpLayerRouter.cors({
      allowedOrigins: dev ? devAllowedOrigin : productionAllowedOrigin,
      allowedMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "SUBSCRIBE", "CALL"],
      credentials: true,
      maxAge: 7200,
    }),
  ),
);

const LayersLive = Layer.mergeAll(
  BunHttpServer.layer({
    port: process.env.IN_PLAYWRIGHT ? 3007 : 3000,
  }),
  effectOpenTelemetry,
  dev && !process.env.IN_PLAYWRIGHT
    ? DevTools.layer().pipe(Layer.provide(effectOpenTelemetry))
    : Layer.empty,
  dev ? Logger.pretty : LoggerLayer,
  PrismaLayer,
  MeilisearchService.Default,
  S3Service.Default,
  Stripe.Default,
  BunFileSystem.layer,
  RateLimiter.layer.pipe(Layer.provide(RateLimiterRedisLayer)),
  RedisClientService.Default,
  RealtimeActivityService.Default.pipe(Layer.provide(RedisClientService.Default)),
  RealtimeActivityAccessCache.Default.pipe(Layer.provide(LivePrismaLayer)),
  RedisKeyValueStoreLayer.pipe(Layer.provide(RedisClientService.Default)),
  WaitTokens.Default.pipe(Layer.provide(RedisClientService.Default)),
  BackgroundJobs.Default,
  Notifications.Default,
  BetterAuthService.Default,
  Zero.Default,
  FetchHttpClient.layer,
  Resend.Default,
  DrizzleLive.pipe(Layer.provide(DrizzleClientLive), Layer.provide(Reactivity.layer)),
  AnalyticsService.Default.pipe(Layer.provideMerge(PosthogService.Default)),
  LoopsLayer,
  AttioService.Default,
  MarketingLayer,
);

const MainRunnable = HttpLayerRouter.serve(AllRoutes).pipe(Layer.provide(LayersLive));

MainRunnable.pipe(
  Layer.launch,
  dev ? Logger.withMinimumLogLevel(LogLevel.Trace) : Effect.map((n) => n),
  Effect.scoped,
  Effect.onError((e) => Effect.sync(() => captureException(e))),
  BunRuntime.runMain,
);
