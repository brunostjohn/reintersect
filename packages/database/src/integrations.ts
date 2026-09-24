export interface GithubInstallationState {
  readonly installationIds: ReadonlyArray<string>;
  readonly requestedAt: string | null;
}

export interface IntegrationConnectionMetadataPayload {
  readonly github?: GithubInstallationState;
}

export interface WorkspaceGithubIntegrationState {
  readonly repositorySelection: "all" | "selected" | null;
  readonly targetType: "Organization" | "User" | null;
  readonly rateLimitedUntil?: string | null;
}

export interface WorkspaceGranolaIntegrationState {
  readonly webhookRegistered: boolean;
  readonly webhookReason: "plan" | "scope" | null;
  readonly lastDeliveryAt: string | null;
  readonly rateLimitedUntil?: string | null;
}

export interface WorkspaceLinearIntegrationState {
  readonly emojiId: string | null;
  readonly emojiProvisionedAt: string | null;
  readonly rateLimitedUntil?: string | null;
}

export interface WorkspaceIntegrationMetadataPayload {
  readonly github?: WorkspaceGithubIntegrationState;
  readonly granola?: WorkspaceGranolaIntegrationState;
  readonly linear?: WorkspaceLinearIntegrationState;
}
