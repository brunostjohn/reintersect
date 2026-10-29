import "#sentry";

import { DevTools, RateLimiter, Reactivity } from "@effect/experimental";
import { FetchHttpClient, HttpApiScalar, HttpLayerRouter, HttpMiddleware } from "@effect/platform";
import { BunFileSystem, BunHttpServer, BunRuntime, BunSocket } from "@effect/platform-bun";
import { ReintersectApi } from "@reintersect/api";
import {
  AppReferencesLayer,
  BackgroundJobs,
  CallSchedulerLive,
  CallSideEffectsLive,
  GithubCoding,
  IntegrationBlocksLayer,
  IntegrationReferenceBlocksLive,
  Notifications,
} from "@reintersect/background-jobs";
import { CodingSandboxRuntimeLive } from "@reintersect/background-jobs/services/codingSandboxRuntimeLive";
import { PrismaService } from "@reintersect/database/effect";
import { PublicRecapQueries, PublicRsvpQueries } from "@reintersect/effect/calls";
import {
  AgentEnvironmentEncryption,
  AnalyticsService,
  AppDevRelayLive,
  AppDomainResolver,
  AppHostedRoutesLive,
  AppRuntime,
  AppRuntimeLogs,
  AppSecretsEncryption,
  AttioService,
  Composio,
  Discord,
  DiscordConnect,
  DrizzleClientLive,
  DrizzleLive,
  HostedRepositoriesLive,
  IntegrationsLive,
  LinkFetcher,
  LiveKit,
  LivePrismaLayer,
  Loops,
  MarketingService,
  McpConnect,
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
  Slack,
  SpeakerDiarizationLive,
  Stripe,
  UserModelCredentials,
  VercelSandbox,
  Voiceprints,
  WaitTokens,
} from "@reintersect/effect/services";
import { LoopsTestServiceLayer } from "@reintersect/effect/test";
import { dev, effectDevTools } from "@reintersect/effect/utils";
import { makeServerZeroDatabase, ServerZero, ServerZeroDatabase } from "@reintersect/zero/server";
import { captureException } from "@sentry/bun";
import { Effect, Layer, Logger, LogLevel } from "effect";
import { AgentApprovalsRPCLive } from "#agentApprovals/handlers";
import { Api } from "#api";
import { AppStreamIngest } from "#appStreams/ingest";
import { IntegrationBlocksRPCLive } from "#apps/blocks/handlers";
import { AppDevRelayRoute } from "#apps/devRelay/route";
import { AppInstallsRPCLive } from "#apps/install/handlers";
import { AppInvocationsRPCLive } from "#apps/invocations/handlers";
import { AppPublishRequestsRPCLive } from "#apps/publishRequests/handlers";
import { AppReferencesRPCLive } from "#apps/references/handlers";
import { AppsRPCLive } from "#apps/registry/handlers";
import { AppSourceRoutes } from "#apps/registry/sourceRoutes";
import { AppRuntimeCallbackRoutes } from "#apps/runtime/routes";
import { CircleChatLayer } from "#circleChat/layer";
import { CliDeviceRPCLive } from "#cli/handlers";
import { StoriesCollabRPCLive } from "#collab/auth/handlers";
import { StoryInternalRoutes } from "#collab/internal/route";
import { CollabLive, drainStoryOwnersFirst } from "#collab/layer";
import { CollabRoutes, CollabSocketAuth } from "#collab/socket/route";
import { ConnectAvatarApiLive } from "#connect/avatarApi";
import { ConnectDiscordInteractionsApiLive } from "#connect/discord/interactionsApi";
import { ConnectDiscordPublicApiLive } from "#connect/discord/publicApi";
import { ConnectInviteApiLive, ConnectRPCLive } from "#connect/handlers";
import { ConnectInviteClaimApiLive } from "#connect/inviteClaimApi";
import { ConnectSlackEventsApiLive } from "#connect/slackEventsApi";
import { ConnectSlackPublicApiLive } from "#connect/slackPublicApi";
import { ConnectViewApiLive } from "#connect/viewApi";
import { ConnectViewAuthApiLive } from "#connect/viewAuth/authApi";
import { CorsMiddleware } from "#cors";
import { drizzle } from "#db";
import { DevCronsApi, DevPostsApi, DevQueuesApi } from "#devApi";
import { EmptyMultipartMiddleware } from "#emptyMultipart";
import { LoggerLayer } from "#log";
import { McpRoutes } from "#mcp/routes";
import { MCP_APP_CONNECT_START_PATH } from "#mcpConnectors/appConnect";
import { McpConnectorsRPCLive } from "#mcpConnectors/handlers";
import {
  AuthRpcMiddlewareLive,
  OrgMiddlewareLive,
  OrgRpcMiddlewareLive,
  PaidRpcMiddlewareLive,
} from "#middleware/index";
import { StoryMutationsLive } from "#mutations/server/stories/layer";
import {
  ReintersectApiDecodeMiddlewareLive,
  ReintersectApiRequestMiddlewareLive,
} from "#public/request";
import { PublicLinksApiLive, WorkspacePublicRecapsApiLive } from "#publicLinks/httpApi";
import {
  ConnectorResourcesLayer,
  GithubReferencesLayer,
  GranolaClientLayer,
  GranolaReferencesLayer,
  LinearIssuesLayer,
  ReferenceDocumentTextLive,
  ReintersectReferencesLayer,
  WebPageCrawlSchedulerLayer,
  WebPagesLayer,
  WebReferencesLayer,
  WorkspaceIntegrationsLayer,
} from "#referenceLayers";
import { AppStreamHookRoutes } from "#routes/appStreamHooks";
import { AppStreamApiLive } from "#routes/appStreams";
import { ReintersectAppApiRoutes } from "#routes/apps";
import { AppTokenJwksRoute } from "#routes/appTokenJwks";
import { AssetThumbnailRoute } from "#routes/assetThumbnail";
import { CallRecapApiLive } from "#routes/calls/recap";
import { CallRsvpApiLive } from "#routes/calls/rsvp";
import { ChatImportJoinRPCLive, ChatImportRPCLive } from "#routes/chatImport";
import { ChatTasksApiLive } from "#routes/chatTasks";
import { DiscordInstallCallbackApiLive } from "#routes/discordInstallCallback";
import {
  AgentAttachmentRoutes,
  AgentEnvironmentVariablesRPCLive,
  AgentsRPCLive,
  AssetApiLive,
  AuthOAuthAuthorizationServer,
  BetterAuth,
  CallApiLive,
  CallGuestApiLive,
  ChatApiLive,
  ConnectionsRPCLive,
  CustomEmojiApiLive,
  DevCronsApiLive,
  DevPostsApiLive,
  DevQueuesApiLive,
  DomainJoinRPCLive,
  FacehashAvatar,
  FileApiLive,
  Health,
  IntegrationApiLive,
  IntegrationsRPCLive,
  IntegrationWebhookApiLive,
  InviteApiLive,
  InviteRPCLive,
  LiveKitWebhookApiLive,
  McpRPCLive,
  MemberApiLive,
  MemberRPCLive,
  ModelRPCLive,
  MuxWebhookApiLive,
  NotificationRPCLive,
  OAuthAuthorizationServer,
  OnboardingApiLive,
  OrganisationApiLive,
  OrganisationRPCLive,
  PosthogProxy,
  PushRPCLive,
  PushTokenApiLive,
  RealtimeActivityRPCLive,
  ReintersectApiHandlersLive,
  Rivet,
  RivetRoot,
  SearchApiLive,
  SentryProxy,
  TeamApiLive,
  TerminalRoutes,
  ToolkitLogoProxy,
  UserApiLive,
  VideosApiLive,
  VideoUploadsApiLive,
  WorkspaceApiLive,
  WorkspaceDomainRPCLive,
  WorkspaceRPCLive,
  ZeroApiLive,
} from "#routes/index";
import { LinkAssetsApiLive } from "#routes/linkAssets";
import { LinkThumbnailRoute } from "#routes/linkThumbnail";
import { McpConnectRoutes } from "#routes/mcpConnect";
import { PassportApiLive } from "#routes/passport";
import { PreviewRoutes } from "#routes/previews";
import { ScreenStudioEmbedApiLive } from "#routes/screenStudio/embedApi";
import { ShareViewerApiLive } from "#routes/shareViewer";
import { SlackOAuthCallbackApiLive } from "#routes/slackOAuthCallback";
import { StagedMessagesApiLive } from "#routes/stagedMessages/index";
import { VoiceApiLive } from "#routes/voice/index";
import { AllRPCs } from "#rpc";
import { effectOpenTelemetry } from "#sentry";
import {
  AgentAttachments,
  BetterAuth as BetterAuthService,
  ProductUsage,
  Zero,
} from "#services/index";
import { RateLimiterRedisLayer } from "#services/rateLimiter";
import { RealtimeActivityService } from "#services/realtimeActivity";
import { RealtimeActivityAccessCache } from "#services/realtimeActivityAccessCache";
import { TerminalRelay } from "#terminal/relay";

export type { Auth } from "#auth/index";
export { ac } from "#auth/acl/index";

const SERVER_IDLE_TIMEOUT_SECONDS = 255;

const RPCLayer = AllRPCs.pipe(
  Layer.provide(
    Layer.mergeAll(
      WorkspaceRPCLive,
      InviteRPCLive,
      McpRPCLive,
      MemberRPCLive,
      OrganisationRPCLive,
      NotificationRPCLive,
      RealtimeActivityRPCLive,
      PushRPCLive,
      ModelRPCLive,
      ConnectionsRPCLive,
      IntegrationsRPCLive,
      AgentEnvironmentVariablesRPCLive,
      WorkspaceDomainRPCLive,
      DomainJoinRPCLive,
      AgentsRPCLive,
      ChatImportRPCLive,
      ChatImportJoinRPCLive,
      ConnectRPCLive,
      AppsRPCLive,
      AppInstallsRPCLive,
      AppPublishRequestsRPCLive,
      AppReferencesRPCLive,
      AgentApprovalsRPCLive,
      IntegrationBlocksRPCLive,
      AppInvocationsRPCLive,
      McpConnectorsRPCLive,
      CliDeviceRPCLive,
      StoriesCollabRPCLive,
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
      LinkAssetsApiLive,
      ScreenStudioEmbedApiLive,
      FileApiLive,
      MemberApiLive,
      OnboardingApiLive,
      OrganisationApiLive,
      TeamApiLive,
      CustomEmojiApiLive,
      AppStreamApiLive,
      WorkspaceApiLive,
      ZeroApiLive,
      UserApiLive,
      InviteApiLive,
      ChatApiLive,
      ChatTasksApiLive,
      StagedMessagesApiLive,
      IntegrationApiLive,
      IntegrationWebhookApiLive,
      CallApiLive,
      CallGuestApiLive,
      CallRsvpApiLive,
      CallRecapApiLive,
      PublicLinksApiLive,
      WorkspacePublicRecapsApiLive.pipe(Layer.provide(OrgMiddlewareLive)),
      ShareViewerApiLive,
      LiveKitWebhookApiLive,
      SearchApiLive,
      PassportApiLive,
      VideoUploadsApiLive,
      VideosApiLive,
      VoiceApiLive,
      MuxWebhookApiLive,
      SlackOAuthCallbackApiLive,
      DiscordInstallCallbackApiLive,
      ConnectInviteApiLive,
      ConnectInviteClaimApiLive,
      ConnectAvatarApiLive,
      ConnectViewApiLive,
      ConnectViewAuthApiLive,
      ConnectSlackPublicApiLive,
      ConnectDiscordPublicApiLive,
      ConnectSlackEventsApiLive,
      ConnectDiscordInteractionsApiLive,
      PushTokenApiLive,
    ),
  ),
  Layer.provide(EmptyMultipartMiddleware),
);

const DocsRoute = dev
  ? HttpApiScalar.layerHttpLayerRouter({
      api: Api,
      path: "/docs",
    })
  : Layer.empty;

const DevRoutes =
  process.env.APP_STAGE === "local-dev"
    ? Layer.mergeAll(
        HttpLayerRouter.addHttpApi(DevQueuesApi).pipe(Layer.provide(DevQueuesApiLive), Layer.fresh),
        HttpLayerRouter.addHttpApi(DevCronsApi).pipe(Layer.provide(DevCronsApiLive), Layer.fresh),
        HttpLayerRouter.addHttpApi(DevPostsApi).pipe(Layer.provide(DevPostsApiLive), Layer.fresh),
      )
    : Layer.empty;

const AdditionalRoutes = HttpLayerRouter.addAll([
  ...AgentAttachmentRoutes,
  ...PreviewRoutes,
  ...TerminalRoutes,
  ...CollabRoutes,
  ...StoryInternalRoutes,
  AppDevRelayRoute,
  BetterAuth,
  OAuthAuthorizationServer,
  AuthOAuthAuthorizationServer,
  Rivet,
  RivetRoot,
  Health,
  FacehashAvatar,
  PosthogProxy,
  SentryProxy,
  ToolkitLogoProxy,
  AssetThumbnailRoute,
  ...AppStreamHookRoutes,
  LinkThumbnailRoute,
]);

const InternalRoutes = Layer.mergeAll(
  HttpApiRoutes,
  DocsRoute,
  DevRoutes,
  AdditionalRoutes,
  RPCLayer,
  McpRoutes,
);

const ReintersectApiRoutes = HttpLayerRouter.addHttpApi(ReintersectApi).pipe(
  Layer.provide(ReintersectApiHandlersLive),
  Layer.provide(ReintersectApiDecodeMiddlewareLive),
  Layer.provide(ReintersectApiRequestMiddlewareLive),
  Layer.fresh,
);

const AnalyticsLayer = AnalyticsService.Default.pipe(Layer.provide(PosthogService.Default));
const PrismaLayer = PrismaService.Default.pipe(Layer.provide(LivePrismaLayer));
const DrizzleLayer = DrizzleLive.pipe(
  Layer.provide(DrizzleClientLive),
  Layer.provide(Reactivity.layer),
);
const AgentAttachmentsLayer = AgentAttachments.Default.pipe(
  Layer.provide(
    Layer.mergeAll(
      AnalyticsLayer,
      BetterAuthService.Default,
      DrizzleLive.pipe(Layer.provide(DrizzleClientLive), Layer.provide(Reactivity.layer)),
      PrismaLayer,
      RedisClientService.Default,
      RedisKeyValueStoreLayer.pipe(Layer.provide(RedisClientService.Default)),
      S3Service.Default,
    ),
  ),
);
const TerminalRelayLayer = TerminalRelay.Default.pipe(
  Layer.provide(
    Layer.mergeAll(
      BetterAuthService.Default,
      DrizzleLive.pipe(Layer.provide(DrizzleClientLive), Layer.provide(Reactivity.layer)),
      RedisClientService.Default,
      RedisKeyValueStoreLayer.pipe(Layer.provide(RedisClientService.Default)),
    ),
  ),
);
const CollabLayer = CollabLive.pipe(
  Layer.provide(Layer.mergeAll(PrismaLayer, RedisClientService.Default)),
);
const CollabSocketAuthLayer = CollabSocketAuth.Default.pipe(
  Layer.provide(
    Layer.mergeAll(
      BetterAuthService.Default,
      DrizzleLayer,
      RedisClientService.Default,
      RedisKeyValueStoreLayer.pipe(Layer.provide(RedisClientService.Default)),
    ),
  ),
);
const LoopsLayer = process.env.IN_PLAYWRIGHT ? LoopsTestServiceLayer : Loops.Default;
const MarketingLayer = MarketingService.DefaultWithoutDependencies.pipe(
  Layer.provide(Layer.mergeAll(AttioService.Default, LoopsLayer, PrismaLayer, S3Service.Default)),
);

const AllRoutes = Layer.mergeAll(
  InternalRoutes,
  ReintersectApiRoutes,
  ReintersectAppApiRoutes,
  McpConnectRoutes,
  AppSourceRoutes,
  AppRuntimeCallbackRoutes,
  AppTokenJwksRoute,
).pipe(Layer.provide(CorsMiddleware));

const AnalyticsLive = AnalyticsService.Default.pipe(Layer.provideMerge(PosthogService.Default));

const ProductUsageLive = ProductUsage.Default.pipe(
  Layer.provide(AnalyticsLive),
  Layer.provide(MarketingLayer),
  Layer.provide(DrizzleLayer),
  Layer.provide(RedisClientService.Default),
);

const LayersLive = Layer.mergeAll(
  BunHttpServer.layer({
    port: Number(
      process.env.STACK_BACKEND_PORT ??
        process.env.PORT ??
        (process.env.IN_PLAYWRIGHT ? 3007 : 3000),
    ),
    idleTimeout: SERVER_IDLE_TIMEOUT_SECONDS,
  }),
  effectOpenTelemetry,
  effectDevTools && !process.env.IN_PLAYWRIGHT
    ? DevTools.layer().pipe(Layer.provide(effectOpenTelemetry))
    : Layer.empty,
  LoggerLayer,
  PrismaLayer,
  ServerZero.Default.pipe(
    Layer.provide(Layer.sync(ServerZeroDatabase, () => makeServerZeroDatabase(drizzle))),
  ),
  MeilisearchService.Default,
  S3Service.Default,
  Mux.Default,
  Stripe.Default,
  LivePrismaLayer,
  BunFileSystem.layer,
  RateLimiter.layer.pipe(Layer.provide(RateLimiterRedisLayer)),
  RedisClientService.Default,
  RealtimeActivityService.Default.pipe(Layer.provide(RedisClientService.Default)),
  RecentActivity.Default.pipe(Layer.provide(RedisClientService.Default)),
  RealtimeActivityAccessCache.Default.pipe(Layer.provide(LivePrismaLayer)),
  RedisKeyValueStoreLayer.pipe(Layer.provide(RedisClientService.Default)),
  WaitTokens.Default.pipe(Layer.provide(RedisClientService.Default)),
  BackgroundJobs.Default,
  AppStreamIngest.DefaultWithoutDependencies.pipe(Layer.provide(PrismaLayer)),
  VercelSandbox.Default,
  CodingSandboxRuntimeLive.pipe(Layer.provide(VercelSandbox.Default)),
  LiveKit.Default,
  SpeakerDiarizationLive.pipe(Layer.provide(FetchHttpClient.layer)),
  Layer.mergeAll(Persons.Default, Voiceprints.Default).pipe(Layer.provide(PrismaLayer)),
  Notifications.Default,
  CallSideEffectsLive.pipe(
    Layer.provideMerge(CallSchedulerLive),
    Layer.provide(Layer.mergeAll(BackgroundJobs.Default, Notifications.Default)),
  ),
  CircleChatLayer,
  StoryMutationsLive,
  BetterAuthService.Default,
  AgentAttachmentsLayer,
  TerminalRelayLayer,
  CollabLayer,
  CollabSocketAuthLayer,
  Zero.Default,
  FetchHttpClient.layer,
  BunSocket.layerWebSocketConstructor,
  Resend.Default,
  DrizzleLayer,
  PublicRecapQueries.Default.pipe(Layer.provide(DrizzleLayer)),
  PublicRsvpQueries.Default.pipe(Layer.provide(DrizzleLayer)),
  AnalyticsLive,
  LoopsLayer,
  AttioService.Default,
  MarketingLayer,
  UserModelCredentials.Live.pipe(
    Layer.provide(Layer.mergeAll(RedisClientService.Default, PrismaLayer, FetchHttpClient.layer)),
  ),
  ResumableStreams.Default,
  Composio.Default,
  AgentEnvironmentEncryption.Default,
  Slack.Default.pipe(Layer.provide(FetchHttpClient.layer)),
  Discord.Default,
  DiscordConnect.Default,
  LinkFetcher.Default.pipe(Layer.provide(FetchHttpClient.layer)),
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
  AppDomainResolver.Default,
  AppDevRelayLive.pipe(Layer.provide(RedisClientService.Default)),
  AppHostedRoutesLive.pipe(Layer.provide(PrismaLayer)),
  AppRuntime.Default.pipe(Layer.provide(Layer.mergeAll(PrismaLayer, FetchHttpClient.layer))),
  AppRuntimeLogs.Default.pipe(Layer.provide(RedisClientService.Default)),
  McpConnect.Default.pipe(
    Layer.provide(Layer.mergeAll(PrismaLayer, RedisClientService.Default, AnalyticsLayer)),
  ),
  WorkspaceIntegrationsLayer,
  GranolaClientLayer,
  GithubReferencesLayer,
  GranolaReferencesLayer,
  LinearIssuesLayer,
  WebPagesLayer,
  WebPageCrawlSchedulerLayer,
  WebReferencesLayer,
  ReferenceDocumentTextLive,
  ReintersectReferencesLayer,
  IntegrationReferenceBlocksLive,
  AppReferencesLayer,
  ConnectorResourcesLayer,
  IntegrationBlocksLayer,
  GithubCoding.Default.pipe(
    Layer.provide(
      Layer.mergeAll(
        PrismaLayer,
        WorkspaceIntegrationsLayer,
        FetchHttpClient.layer,
        RedisClientService.Default,
        RedisKeyValueStoreLayer.pipe(Layer.provide(RedisClientService.Default)),
        AnalyticsLayer,
      ),
    ),
  ),
  ProductUsageLive,
  HostedRepositoriesLive.pipe(Layer.provide(PrismaLayer)),
).pipe(Layer.provideMerge(AppSecretsEncryption.Default)) satisfies Layer.Layer<
  Layer.Layer.Success<typeof CircleChatLayer>,
  unknown,
  unknown
>;

const MainRunnable = HttpLayerRouter.serve(AllRoutes).pipe(
  HttpMiddleware.withTracerDisabledWhen(
    (request) =>
      request.url.startsWith("/hooks/") || request.url.startsWith(MCP_APP_CONNECT_START_PATH),
  ),
  Layer.provideMerge(LayersLive),
  drainStoryOwnersFirst,
);

const minimumLogLevel = () => {
  if (process.env.IN_PLAYWRIGHT) return LogLevel.Warning;
  return dev ? LogLevel.Trace : LogLevel.Info;
};

MainRunnable.pipe(
  Layer.launch,
  Logger.withMinimumLogLevel(minimumLogLevel()),
  Effect.scoped,
  Effect.onError((e) => Effect.sync(() => captureException(e))),
  BunRuntime.runMain,
);
