import type {
  WorkspaceIntegrationFreshness,
  WorkspaceIntegrationRow,
} from "#types/workspaceIntegrations";

export const notRefreshed = (row: WorkspaceIntegrationRow): WorkspaceIntegrationFreshness => ({
  integrationId: row.id,
  provider: row.provider,
  refreshed: false,
  tokenExpiresAt: row.tokenExpiresAt,
});
