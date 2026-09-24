import type {
  IntegrationProvider,
  WorkspaceGithubIntegrationAuth,
  WorkspaceGranolaIntegrationAuth,
  WorkspaceIntegration,
  WorkspaceLinearIntegrationAuth,
} from "@reintersect/database";
import type { Duration } from "effect";
import type { FreshnessOutcome } from "#types/integrations";

export interface BeginWorkspaceIntegrationOptions {
  readonly orgId: string;
  readonly memberId: string;
  readonly provider: IntegrationProvider;
  readonly returnTo: string | null;
}

export interface WorkspaceAuthorizationGrant {
  readonly code: string | null;
  readonly installationId: string | null;
  readonly error: string | null;
}

export interface CompleteWorkspaceIntegrationOptions {
  readonly provider: IntegrationProvider;
  readonly state: string;
  readonly grant: WorkspaceAuthorizationGrant;
}

export interface CompletedWorkspaceIntegration {
  readonly integrationId: string;
  readonly orgId: string;
  readonly provider: IntegrationProvider;
  readonly accountLabel: string | null;
  readonly returnTo: string | null;
}

export type AllWorkspaceAuthTypes = {
  Github: WorkspaceGithubIntegrationAuth;
  Linear: WorkspaceLinearIntegrationAuth;
  Granola: WorkspaceGranolaIntegrationAuth;
};

export type WorkspaceAuthDBKeys =
  | "id"
  | "integration"
  | "integrationId"
  | "createdAt"
  | "updatedAt"
  | "metadata";

export type WorkspaceSpecificsWithoutDBKeys<P extends IntegrationProvider> = Omit<
  AllWorkspaceAuthTypes[P],
  WorkspaceAuthDBKeys
>;

export interface WorkspaceIntegrationRow extends WorkspaceIntegration {
  readonly githubProviderSpecifics: WorkspaceSpecificsWithoutDBKeys<"Github"> | null;
  readonly linearProviderSpecifics: WorkspaceSpecificsWithoutDBKeys<"Linear"> | null;
  readonly granolaProviderSpecifics: WorkspaceSpecificsWithoutDBKeys<"Granola"> | null;
}

export interface EnsureFreshForOrgOptions {
  readonly orgId: string;
  readonly providers?: ReadonlyArray<IntegrationProvider>;
  readonly horizon?: Duration.Duration;
}

export interface WorkspaceIntegrationFreshness {
  readonly integrationId: string;
  readonly provider: IntegrationProvider;
  readonly refreshed: boolean;
  readonly tokenExpiresAt: Date | null;
}

export type WorkspaceFreshnessOutcome = FreshnessOutcome<WorkspaceIntegrationFreshness>;

export interface WebhookReconcileOutcome {
  readonly reconciled: number;
}

export interface ReconcileWorkspaceWebhookOptions {
  readonly provider: IntegrationProvider;
  readonly event: string | null;
  readonly payload: unknown;
}
