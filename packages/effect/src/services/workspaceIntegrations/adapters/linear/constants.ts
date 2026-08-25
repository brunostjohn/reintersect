import type { WorkspaceSpecificsWithoutDBKeys } from "#types/workspaceIntegrations";

export const WORKSPACE_LINEAR_SPECIFICS_SELECT = {
  accessToken: true,
  refreshToken: true,
  expiresAt: true,
  scope: true,
  tokenType: true,
  revokedAt: true,
} as const satisfies Record<keyof WorkspaceSpecificsWithoutDBKeys<"Linear">, true>;
