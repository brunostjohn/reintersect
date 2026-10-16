import { Duration } from "effect";

export const APP_BUILDER_TOKEN_PREFIX = "reibld_";

export const APP_BUILDER_TOKEN_BYTES = 32;

export const APP_BUILDER_API_PATH = "/v0/apps";

export const AGENT_PREVIEW_MEMORY = Duration.days(30);

export const appBuilderTokenKey = (tokenHash: string) =>
  `reintersect:apps:builder-token:${tokenHash}`;

export const agentPreviewKey = (conversationId: string, versionId: string) =>
  `reintersect:apps:builder-preview:${conversationId}:${versionId}`;
