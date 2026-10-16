import type { HttpClient } from "@effect/platform";
import type { PrismaService, WorkspaceIntegration } from "@reintersect/database";
import type { Duration, Effect } from "effect";
import type { IntegrationAdapterError } from "#errors/index";
import type { WorkspaceSetupSession } from "#schema/integrations";
import type { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";
import type { AnalyticsService } from "#services/analytics/index";
import type { Composio } from "#services/composio/index";
import type { IntegrationsError } from "#types/integrations";
import type {
  ReconcileWorkspaceWebhookOptions,
  WebhookReconcileOutcome,
  WorkspaceAuthorizationGrant,
  WorkspaceIntegrationFreshness,
  WorkspaceIntegrationRow,
} from "#types/workspaceIntegrations";

export type WorkspaceAdapterContext =
  | PrismaService
  | Composio
  | HttpClient.HttpClient
  | AnalyticsService
  | AppSecretsEncryption;

export type WorkspaceAdapterEffect<A> = Effect.Effect<
  A,
  IntegrationsError,
  WorkspaceAdapterContext
>;

export interface WorkspaceAuthorizeUrlOptions {
  readonly state: string;
  readonly redirectUri: string;
}

export interface WorkspaceCompleteOptions {
  readonly session: WorkspaceSetupSession;
  readonly grant: WorkspaceAuthorizationGrant;
  readonly redirectUri: string;
}

export interface CompletedWorkspaceFlow {
  readonly integration: WorkspaceIntegration;
  readonly accessToken: string;
}

export interface WorkspaceRefreshOptions {
  readonly orgId: string;
  readonly horizon?: Duration.Duration;
}

export interface WorkspaceIntegrationAdapter {
  readonly buildAuthorizeUrl: (
    options: WorkspaceAuthorizeUrlOptions,
  ) => Effect.Effect<URL, IntegrationAdapterError>;
  readonly complete: (
    options: WorkspaceCompleteOptions,
  ) => WorkspaceAdapterEffect<CompletedWorkspaceFlow>;
  readonly needsRefresh: (
    row: WorkspaceIntegrationRow,
    horizon?: Duration.Duration,
  ) => Effect.Effect<boolean>;
  readonly refreshUnderLock: (
    options: WorkspaceRefreshOptions,
  ) => WorkspaceAdapterEffect<WorkspaceIntegrationFreshness>;
  readonly reconcileWebhook: (
    options: ReconcileWorkspaceWebhookOptions,
  ) => WorkspaceAdapterEffect<WebhookReconcileOutcome>;
}
