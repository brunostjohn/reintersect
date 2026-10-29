import type { RedisError } from "@reintersect/effect/errors";
import type { JSONContent } from "@tiptap/core";
import type { CreateQueueError } from "#exports/errors/index";
import { DevTools, Reactivity } from "@effect/experimental";
import { FetchHttpClient } from "@effect/platform";
import { BunFileSystem } from "@effect/platform-bun";
import * as OtelApi from "@opentelemetry/api";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { OpenRouterModels } from "@reintersect/effect/ai";
import { HarnessAdaptersLive } from "@reintersect/effect/ai/harness";
import { PublicRecapQueries, PublicRsvpQueries } from "@reintersect/effect/calls";
import {
  AgentEnvironmentEncryption,
  AiObservability,
  AnalyticsService,
  AppDomainResolver,
  AppSecretsEncryption,
  AttioService,
  Composio,
  ComposioExecuteClient,
  ConnectedToolCatalogLive,
  ConnectorCatalogComposio,
  ConnectorResources,
  log as createLog,
  DecisionSourceMaterial,
  DrizzleClientLive,
  DrizzleLive,
  Expo,
  Firecrawl,
  GithubReferences,
  GranolaClient,
  GranolaReferences,
  getLoggerLayer,
  HostedRepositoriesLive,
  IntegrationsLive,
  LinearIssues,
  LinkFetcher,
  LivePrismaLayer,
  Loops,
  MarketingService,
  McpAppClients,
  MeilisearchService,
  Mux,
  PosthogService,
  RecentActivity,
  RedisClientService,
  RedisKeyValueStoreLayer,
  ReferenceDocumentText,
  ReintersectReferences,
  Resend,
  ResumableStreams,
  S3Service,
  Stripe,
  TypeSafe,
  UserModelCredentials,
  VercelSandbox,
  WaitTokens,
  type WebPageCrawlScheduler,
  WebPages,
  WebPush,
  WebReferences,
  WorkspaceIntegrationsLive,
} from "@reintersect/effect/services";
import { LoopsTestServiceLayer } from "@reintersect/effect/test";
import { effectDevTools } from "@reintersect/effect/utils";
import { proseText } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { ServerZero, ServerZeroDatabaseLive } from "@reintersect/zero/server";
import { type ConfigError, Layer } from "effect";
import { ActivitySummaryModel } from "#activity/summary/model";
import { OpenRouterLive } from "#ai";
import { IntegrationBlocksAgentLive } from "#ai/tools/integrations/blocksLayer";
import { AppReferencesLayer } from "#apps/live";
import { CardTaskModel } from "#circleChat/cards/model";
import { CircleChatFlagLive } from "#circleChat/flag";
import { DormantCardSearch } from "#circleChat/load/retrieval";
import { env } from "#env";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { HomeBriefModel } from "#home/briefModel";
import { effectOpenTelemetry, SentryLayer } from "#instrument";
import { ChatNotificationsFlagCache } from "#notifications/circleChat/flag";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { CodingReviewSnapshots } from "#services/codingReviewSnapshots";
import { CodingSandboxRuntimeLive } from "#services/codingSandboxRuntime";
import { CodingWorkspace } from "#services/codingWorkspace";
import { CodingWorkspaceAttachments } from "#services/codingWorkspaceAttachments";
import { CodingWorkspaceCache } from "#services/codingWorkspaceCache";
import { CodingWorkspaceMaterializeLive } from "#services/codingWorkspaceMaterialize";
import { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import { HarnessSessionBackup } from "#services/harnessSessionBackup";
import { HarnessSessions } from "#services/harnessSessions";
import { MemoryRepositoryAccessLive } from "#services/memoryRepositoryAccess";
import { PushReceiptsQueue } from "#services/pushReceiptsQueue";
import { ReintersectSearch } from "#services/reintersectSearch/index";
import { StructuringExportStorage } from "#services/structuringExportStorage";
import { VideoMedia } from "#services/videoMedia";
import { WebPageCrawlSchedulerLive } from "#services/webPageCrawlScheduler";
import { StoryCollabClient } from "#stories/collab/client";
import { StoryScheduling } from "#stories/scheduling";
import { StoryTaskLogWriter } from "#stories/task/log";

const log = createLog(env.AXIOM_DATASET, env.AXIOM_TOKEN, () => {
  const spanContext = OtelApi.trace.getActiveSpan()?.spanContext();

  return spanContext ? { span_id: spanContext.spanId, trace_id: spanContext.traceId } : {};
});
const PrismaLayer = PrismaService.Default.pipe(Layer.provide(LivePrismaLayer));
const DrizzleLayer = DrizzleLive.pipe(
  Layer.provide(DrizzleClientLive.pipe(Layer.provide(Reactivity.layer))),
);
const MeilisearchLayer = MeilisearchService.Default;
const LoopsLayer = process.env.IN_PLAYWRIGHT ? LoopsTestServiceLayer : Loops.Default;
const ReintersectSearchLayer = ReintersectSearch.DefaultWithoutDependencies.pipe(
  Layer.provide(Layer.mergeAll(MeilisearchLayer, PrismaLayer)),
);
const MarketingLayer = MarketingService.DefaultWithoutDependencies.pipe(
  Layer.provide(Layer.mergeAll(AttioService.Default, LoopsLayer, PrismaLayer, S3Service.Default)),
);
const AnalyticsLayer = AnalyticsService.Default.pipe(Layer.provide(PosthogService.Default));
const WorkspaceIntegrationsLayer = WorkspaceIntegrationsLive.pipe(
  Layer.provide(
    Layer.mergeAll(
      RedisClientService.Default,
      PrismaLayer,
      FetchHttpClient.layer,
      Composio.Default,
      AnalyticsLayer,
      AppSecretsEncryption.Default,
    ),
  ),
);
const GranolaClientLayer = GranolaClient.Default.pipe(Layer.provide(FetchHttpClient.layer));
const ReferenceDependenciesLayer = Layer.mergeAll(
  PrismaLayer,
  WorkspaceIntegrationsLayer,
  FetchHttpClient.layer,
  AppSecretsEncryption.Default,
);
const GithubReferencesLayer = GithubReferences.Default.pipe(
  Layer.provide(ReferenceDependenciesLayer),
);
const LinearIssuesLayer = LinearIssues.Default.pipe(Layer.provide(ReferenceDependenciesLayer));
const GranolaReferencesLayer = GranolaReferences.Default.pipe(
  Layer.provide(Layer.mergeAll(ReferenceDependenciesLayer, GranolaClientLayer)),
);
const WebPagesLayer = WebPages.Default.pipe(Layer.provide(PrismaLayer));
const LinkFetcherLayer = LinkFetcher.Default.pipe(Layer.provide(FetchHttpClient.layer));
const WebPageCrawlSchedulerLayer: Layer.Layer<
  WebPageCrawlScheduler,
  ConfigError.ConfigError | CreateQueueError | RedisError
> = WebPageCrawlSchedulerLive.pipe(Layer.provide(BackgroundJobs.Default));
const WebReferencesLayer = WebReferences.Default.pipe(
  Layer.provide(Layer.merge(WebPagesLayer, WebPageCrawlSchedulerLayer)),
);
const ReferenceDocumentTextLive = Layer.succeed(ReferenceDocumentText, {
  titleText: (document) => proseText(document as JSONContent),
});
const ReintersectReferencesLayer = ReintersectReferences.Default.pipe(
  Layer.provide(Layer.merge(PrismaLayer, ReferenceDocumentTextLive)),
);
const DecisionSourceMaterialLayer = DecisionSourceMaterial.Default.pipe(
  Layer.provide(Layer.mergeAll(GithubReferencesLayer, GranolaReferencesLayer, LinearIssuesLayer)),
);
const ConnectorResourcesLayer = ConnectorResources.Default.pipe(
  Layer.provide(
    Layer.mergeAll(
      PrismaLayer,
      GithubReferencesLayer,
      GranolaReferencesLayer,
      LinearIssuesLayer,
      WebReferencesLayer,
      ReintersectReferencesLayer,
      AppReferencesLayer,
    ),
  ),
);
const GithubCodingLayer = GithubCoding.Default.pipe(
  Layer.provide(
    Layer.mergeAll(
      PrismaLayer,
      WorkspaceIntegrationsLayer,
      FetchHttpClient.layer,
      RedisClientService.Default,
      RedisKeyValueStoreLayer.pipe(Layer.provide(RedisClientService.Default)),
      AnalyticsLayer,
      AppSecretsEncryption.Default,
    ),
  ),
);
const CodingEnvironmentVariablesLayer = CodingEnvironmentVariables.Default.pipe(
  Layer.provide(Layer.mergeAll(PrismaLayer, AgentEnvironmentEncryption.Default)),
);
const CodingWorkspaceCacheLayer = CodingWorkspaceCache.Default;
const CodingWorkspaceAttachmentsLayer = CodingWorkspaceAttachments.Default;
const CodingWorkspaceMaterializeLayer = CodingWorkspaceMaterializeLive.pipe(
  Layer.provide(Layer.mergeAll(PrismaLayer, S3Service.Default)),
);
const CodingWorkspaceSetupLayer = CodingWorkspaceSetup.Default.pipe(
  Layer.provide(Layer.mergeAll(CodingWorkspaceCacheLayer, CodingEnvironmentVariablesLayer)),
);
const CodingSandboxRuntimeLayer = CodingSandboxRuntimeLive.pipe(
  Layer.provide(VercelSandbox.Default),
);
const HarnessSessionsLayer = HarnessSessions.Default.pipe(Layer.provide(PrismaLayer));
const CodingReviewSnapshotsLayer = CodingReviewSnapshots.Default.pipe(
  Layer.provide(Layer.mergeAll(PrismaLayer, VercelSandbox.Default)),
);
const HarnessSessionBackupLayer = HarnessSessionBackup.Default.pipe(
  Layer.provide(Layer.mergeAll(PrismaLayer, S3Service.Default, VercelSandbox.Default)),
);
const AgentMemoryLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provide(Layer.mergeAll(PrismaLayer, MeilisearchLayer)),
);
const MemoryRepositoryAccessLayer = MemoryRepositoryAccessLive.pipe(
  Layer.provide(
    Layer.mergeAll(
      GithubCodingLayer,
      RedisClientService.Default,
      RedisKeyValueStoreLayer.pipe(Layer.provide(RedisClientService.Default)),
    ),
  ),
);
const CodingWorkspaceLayer = CodingWorkspace.Default.pipe(
  Layer.provide(
    Layer.mergeAll(
      PrismaLayer,
      VercelSandbox.Default,
      CodingEnvironmentVariablesLayer,
      CodingWorkspaceCacheLayer,
      CodingWorkspaceAttachmentsLayer,
      CodingWorkspaceSetupLayer,
      GithubCodingLayer,
      CodingSandboxRuntimeLayer,
      AnalyticsLayer,
    ),
  ),
);

export const MainLive = Layer.mergeAll(
  effectOpenTelemetry,
  effectDevTools && !process.env.IN_PLAYWRIGHT
    ? DevTools.layer().pipe(Layer.provide(effectOpenTelemetry))
    : Layer.empty,
  getLoggerLayer(log),
  PrismaLayer,
  ServerZero.Default.pipe(Layer.provide(ServerZeroDatabaseLive)),
  MeilisearchLayer,
  ReintersectSearchLayer,
  PosthogService.Default,
  AiObservability.Default.pipe(Layer.provide(PosthogService.Default)),
  AnalyticsLayer,
  S3Service.Default,
  Stripe.Default,
  BunFileSystem.layer,
  RedisClientService.Default,
  RedisKeyValueStoreLayer.pipe(Layer.provide(RedisClientService.Default)),
  RecentActivity.Default.pipe(Layer.provide(RedisClientService.Default)),
  WaitTokens.Default.pipe(Layer.provide(RedisClientService.Default)),
  Resend.Default,
  DrizzleLayer,
  PublicRecapQueries.Default.pipe(Layer.provide(DrizzleLayer)),
  PublicRsvpQueries.Default.pipe(Layer.provide(DrizzleLayer)),
  FetchHttpClient.layer,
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
  ConnectorCatalogComposio.Default,
  ComposioExecuteClient.Default,
  ConnectedToolCatalogLive.pipe(
    Layer.provide(
      Layer.mergeAll(
        ConnectorCatalogComposio.Default,
        MeilisearchLayer,
        PrismaLayer,
        RedisClientService.Default,
      ),
    ),
  ),
  AgentEnvironmentEncryption.Default,
  AppSecretsEncryption.Default,
  AppDomainResolver.Default,
  McpAppClients.Default.pipe(
    Layer.provide(
      Layer.mergeAll(PrismaLayer, RedisClientService.Default, AppSecretsEncryption.Default),
    ),
  ),
  IntegrationBlocksAgentLive,
  VercelSandbox.Default,
  CodingSandboxRuntimeLayer,
  CodingEnvironmentVariablesLayer,
  CodingWorkspaceCacheLayer,
  CodingWorkspaceAttachmentsLayer,
  CodingWorkspaceMaterializeLayer,
  CodingWorkspaceSetupLayer,
  GithubCodingLayer,
  CodingWorkspaceLayer,
  CodingReviewSnapshotsLayer,
  HarnessSessionsLayer,
  HarnessSessionBackupLayer,
  HarnessAdaptersLive,
  HostedRepositoriesLive.pipe(Layer.provide(PrismaLayer)),
  IntegrationsLive.pipe(
    Layer.provide(
      Layer.mergeAll(
        RedisClientService.Default,
        PrismaLayer,
        FetchHttpClient.layer,
        Composio.Default,
        AnalyticsLayer,
        AppSecretsEncryption.Default,
      ),
    ),
  ),
  WorkspaceIntegrationsLayer,
  GranolaClientLayer,
  WebPagesLayer,
  LinkFetcherLayer,
  Firecrawl.Default,
  TypeSafe.Default,
  WebPageCrawlSchedulerLayer,
  WebReferencesLayer,
  ReferenceDocumentTextLive,
  ReintersectReferencesLayer,
  ConnectorResourcesLayer,
  DecisionSourceMaterialLayer,
  AgentMemoryLayer,
  MemoryRepositoryAccessLayer,
  OpenRouterLive,
  Mux.Default,
  VideoMedia.Default.pipe(Layer.provide(Mux.Default)),
  Expo.Default,
  PushReceiptsQueue.Default,
  CircleChatFlagLive.pipe(Layer.provide(Layer.mergeAll(PrismaLayer, PosthogService.Default))),
  DormantCardSearch.Default.pipe(Layer.provide(MeilisearchLayer)),
  CardTaskModel.Default.pipe(
    Layer.provide(
      Layer.mergeAll(
        OpenRouterLive,
        AiObservability.Default.pipe(Layer.provide(PosthogService.Default)),
      ),
    ),
  ),
  HomeBriefModel.Default.pipe(
    Layer.provide(
      Layer.mergeAll(
        OpenRouterLive,
        AiObservability.Default.pipe(Layer.provide(PosthogService.Default)),
      ),
    ),
  ),
  ActivitySummaryModel.Default.pipe(
    Layer.provide(
      Layer.mergeAll(
        OpenRouterLive,
        AiObservability.Default.pipe(Layer.provide(PosthogService.Default)),
      ),
    ),
  ),
  ChatNotificationsFlagCache.Default.pipe(
    Layer.provide(Layer.mergeAll(PrismaLayer, PosthogService.Default)),
  ),
  StructuringExportStorage.Default,
  StoryCollabClient.Default.pipe(Layer.provide(FetchHttpClient.layer)),
  StoryTaskLogWriter.DefaultWithoutDependencies.pipe(Layer.provide(PrismaLayer)),
  OpenRouterModels.Default,
  StoryScheduling.Default,
);

export type LayersProvidedByMainLive = Layer.Layer.Success<typeof MainLive>;
