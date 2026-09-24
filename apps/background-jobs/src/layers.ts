import { DevTools, Reactivity } from "@effect/experimental";
import { FetchHttpClient } from "@effect/platform";
import { BunFileSystem } from "@effect/platform-bun";
import * as OtelApi from "@opentelemetry/api";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  AgentEnvironmentEncryption,
  AiObservability,
  AnalyticsService,
  AttioService,
  Composio,
  ConnectorResources,
  log as createLog,
  DrizzleClientLive,
  DrizzleLive,
  GithubReferences,
  GranolaClient,
  GranolaReferences,
  getLoggerLayer,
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
  VercelSandbox,
  WaitTokens,
  WebPush,
  WorkspaceIntegrationsLive,
} from "@reintersect/effect/services";
import { LoopsTestServiceLayer } from "@reintersect/effect/test";
import { effectDevTools } from "@reintersect/effect/utils";
import { Layer } from "effect";
import { OpenRouterLive } from "#ai";
import { env } from "#env";
import { effectOpenTelemetry, SentryLayer } from "#instrument";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { CodingSandboxRuntimeLive } from "#services/codingSandboxRuntime";
import { CodingWorkspace } from "#services/codingWorkspace";
import { CodingWorkspaceAttachments } from "#services/codingWorkspaceAttachments";
import { CodingWorkspaceCache } from "#services/codingWorkspaceCache";
import { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import { MemoryRepositoryAccessLive } from "#services/memoryRepositoryAccess";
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
const AnalyticsLayer = AnalyticsService.Default.pipe(Layer.provide(PosthogService.Default));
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
const GranolaClientLayer = GranolaClient.Default.pipe(Layer.provide(FetchHttpClient.layer));
const ReferenceDependenciesLayer = Layer.mergeAll(
  PrismaLayer,
  WorkspaceIntegrationsLayer,
  FetchHttpClient.layer,
);
const GithubReferencesLayer = GithubReferences.Default.pipe(
  Layer.provide(ReferenceDependenciesLayer),
);
const LinearIssuesLayer = LinearIssues.Default.pipe(Layer.provide(ReferenceDependenciesLayer));
const GranolaReferencesLayer = GranolaReferences.Default.pipe(
  Layer.provide(Layer.mergeAll(ReferenceDependenciesLayer, GranolaClientLayer)),
);
const ConnectorResourcesLayer = ConnectorResources.Default.pipe(
  Layer.provide(
    Layer.mergeAll(PrismaLayer, GithubReferencesLayer, GranolaReferencesLayer, LinearIssuesLayer),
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
    ),
  ),
);
const CodingEnvironmentVariablesLayer = CodingEnvironmentVariables.Default.pipe(
  Layer.provide(Layer.mergeAll(PrismaLayer, AgentEnvironmentEncryption.Default)),
);
const CodingWorkspaceCacheLayer = CodingWorkspaceCache.Default;
const CodingWorkspaceAttachmentsLayer = CodingWorkspaceAttachments.Default;
const CodingWorkspaceSetupLayer = CodingWorkspaceSetup.Default.pipe(
  Layer.provide(Layer.mergeAll(CodingWorkspaceCacheLayer, CodingEnvironmentVariablesLayer)),
);
const CodingSandboxRuntimeLayer = CodingSandboxRuntimeLive.pipe(
  Layer.provide(VercelSandbox.Default),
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
  AgentEnvironmentEncryption.Default,
  VercelSandbox.Default,
  CodingSandboxRuntimeLayer,
  CodingEnvironmentVariablesLayer,
  CodingWorkspaceCacheLayer,
  CodingWorkspaceAttachmentsLayer,
  CodingWorkspaceSetupLayer,
  GithubCodingLayer,
  CodingWorkspaceLayer,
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
  GranolaClientLayer,
  ConnectorResourcesLayer,
  AgentMemoryLayer,
  MemoryRepositoryAccessLayer,
  OpenRouterLive,
);

export type LayersProvidedByMainLive = Layer.Layer.Success<typeof MainLive>;
