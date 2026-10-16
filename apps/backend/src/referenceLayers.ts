import type { JSONContent } from "@tiptap/core";
import { FetchHttpClient } from "@effect/platform";
import {
  AppReferencesLayer,
  BackgroundJobs,
  WebPageCrawlSchedulerLive,
} from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  AppSecretsEncryption,
  Composio,
  ConnectorResources,
  GithubReferences,
  GranolaClient,
  GranolaReferences,
  LinearIssues,
  LivePrismaLayer,
  PosthogService,
  RedisClientService,
  ReferenceDocumentText,
  ReintersectReferences,
  WebPages,
  WebReferences,
  WorkspaceIntegrationsLive,
} from "@reintersect/effect/services";
import { proseText } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Layer } from "effect";

const AnalyticsLayer = AnalyticsService.Default.pipe(Layer.provide(PosthogService.Default));
const PrismaLayer = PrismaService.Default.pipe(Layer.provide(LivePrismaLayer));

export const WorkspaceIntegrationsLayer = WorkspaceIntegrationsLive.pipe(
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

export const GranolaClientLayer = GranolaClient.Default.pipe(Layer.provide(FetchHttpClient.layer));

const ReferenceDependenciesLayer = Layer.mergeAll(
  PrismaLayer,
  WorkspaceIntegrationsLayer,
  FetchHttpClient.layer,
  AppSecretsEncryption.Default,
);

export const GithubReferencesLayer = GithubReferences.Default.pipe(
  Layer.provide(ReferenceDependenciesLayer),
);

export const LinearIssuesLayer = LinearIssues.Default.pipe(
  Layer.provide(ReferenceDependenciesLayer),
);

export const GranolaReferencesLayer = GranolaReferences.Default.pipe(
  Layer.provide(Layer.merge(ReferenceDependenciesLayer, GranolaClientLayer)),
);

export const WebPagesLayer = WebPages.Default.pipe(Layer.provide(PrismaLayer));

export const WebPageCrawlSchedulerLayer = WebPageCrawlSchedulerLive.pipe(
  Layer.provide(BackgroundJobs.Default),
);

export const WebReferencesLayer = WebReferences.Default.pipe(
  Layer.provide(Layer.merge(WebPagesLayer, WebPageCrawlSchedulerLayer)),
);

export const ReferenceDocumentTextLive = Layer.succeed(ReferenceDocumentText, {
  titleText: (document) => proseText(document as JSONContent),
});

export const ReintersectReferencesLayer = ReintersectReferences.Default.pipe(
  Layer.provide(Layer.merge(PrismaLayer, ReferenceDocumentTextLive)),
);

export const ConnectorResourcesLayer = ConnectorResources.Default.pipe(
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
