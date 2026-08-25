import type { IntegrationProvider } from "@reintersect/database";
import type { BegunIntegration } from "#services/integrations/context";
import type { IntegrationsError } from "#types/integrations";
import type {
  BeginWorkspaceIntegrationOptions,
  CompletedWorkspaceIntegration,
  CompleteWorkspaceIntegrationOptions,
  EnsureFreshForOrgOptions,
  ReconcileWorkspaceWebhookOptions,
  WebhookReconcileOutcome,
  WorkspaceFreshnessOutcome,
} from "#types/workspaceIntegrations";
import { Context, type Effect, type Option } from "effect";

export type {
  BeginWorkspaceIntegrationOptions,
  EnsureFreshForOrgOptions,
  WebhookReconcileOutcome,
  WorkspaceFreshnessOutcome,
  WorkspaceIntegrationFreshness,
} from "#types/workspaceIntegrations";

export interface WorkspaceSetupMatch {
  readonly orgId: string;
  readonly provider: IntegrationProvider;
}

export class WorkspaceIntegrations extends Context.Tag(
  "@reintersect/effect/services/WorkspaceIntegrations",
)<
  WorkspaceIntegrations,
  {
    begin: (
      options: BeginWorkspaceIntegrationOptions,
    ) => Effect.Effect<BegunIntegration, IntegrationsError>;
    findSetup: (
      state: string,
    ) => Effect.Effect<Option.Option<WorkspaceSetupMatch>, IntegrationsError>;
    complete: (
      options: CompleteWorkspaceIntegrationOptions,
    ) => Effect.Effect<CompletedWorkspaceIntegration, IntegrationsError>;
    ensureFreshForOrg: (
      options: EnsureFreshForOrgOptions,
    ) => Effect.Effect<ReadonlyArray<WorkspaceFreshnessOutcome>>;
    reconcileWebhook: (
      options: ReconcileWorkspaceWebhookOptions,
    ) => Effect.Effect<WebhookReconcileOutcome, IntegrationsError>;
  }
>() {}
