import type { WorkspaceSpecificsWithoutDBKeys } from "#types/workspaceIntegrations";
import { Duration } from "effect";

export const GITHUB_APP_ID_KEY = "GITHUB_APP_ID";
export const GITHUB_APP_PRIVATE_KEY_KEY = "GITHUB_APP_PRIVATE_KEY";

export const GITHUB_APP_JWT_TTL = Duration.minutes(9);
export const GITHUB_APP_JWT_BACKDATE = Duration.minutes(1);
export const GITHUB_INSTALLATION_TOKEN_REFRESH_MARGIN = Duration.minutes(15);

export const WORKSPACE_GITHUB_SPECIFICS_SELECT = {
  installationId: true,
  accessToken: true,
  expiresAt: true,
  suspendedAt: true,
  revokedAt: true,
} as const satisfies Record<keyof WorkspaceSpecificsWithoutDBKeys<"Github">, true>;
