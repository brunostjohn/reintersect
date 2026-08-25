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
}

export interface WorkspaceIntegrationMetadataPayload {
  readonly github?: WorkspaceGithubIntegrationState;
}
