import "@/sentry";

import { DevTools, RateLimiter, Reactivity } from "@effect/experimental";
import { FetchHttpClient, HttpApiScalar, HttpLayerRouter } from "@effect/platform";
import { BunFileSystem, BunHttpServer, BunRuntime } from "@effect/platform-bun";
import { BackgroundJobs, Notifications } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database/effect";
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
import { layerStoreRedis } from "@/services/rateLimiter";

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

const AllRoutes = Layer.mergeAll(HttpApiRoutes, DocsRoute, AdditionalRoutes, RPCLayer).pipe(
  Layer.provide(
    HttpLayerRouter.cors({
      allowedOrigins: dev
        ? [
            `http://localhost:${process.env.IN_PLAYWRIGHT ? "5177" : "5173"}`,
            "http://localhost:4000",
          ]
        : (o) => /(.*\.reintersect\.com$)|(app:\/\/.*)/.test(o),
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
  BackgroundJobs.Default,
  Notifications.Default,
  BetterAuthService.Default,
  Zero.Default,
  FetchHttpClient.layer,
  Resend.Default,
  DrizzleLive.pipe(Layer.provide(DrizzleClientLive), Layer.provide(Reactivity.layer)),
);

const MainRunnable = HttpLayerRouter.serve(AllRoutes).pipe(Layer.provide(LayersLive));

MainRunnable.pipe(
  Layer.launch,
  dev ? Logger.withMinimumLogLevel(LogLevel.Trace) : Effect.map((n) => n),
  Effect.scoped,
  Effect.onError((e) => Effect.sync(() => captureException(e))),
  BunRuntime.runMain,
);
