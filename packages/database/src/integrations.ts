export interface GithubInstallationState {
  readonly installationIds: ReadonlyArray<string>;
  readonly requestedAt: string | null;
}

export interface IntegrationConnectionMetadataPayload {
  readonly github?: GithubInstallationState;
}
