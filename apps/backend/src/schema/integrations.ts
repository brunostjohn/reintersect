import { GithubInstallStatusSchema, IntegrationProviderSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";

export type { GithubInstallStatus, IntegrationProviderValue } from "@reintersect/effect/schema";
export { GithubInstallStatusSchema, IntegrationProviderSchema };

export const IntegrationCallbackReasonSchema = Schema.Literal(
  "unknown-integration",
  "integration-not-configured",
  "integration-rejected",
  "integration-state-mismatch",
  "integration-session-expired",
  "integration-unavailable",
  "github-install-requested",
  "github-install-unverified",
);
export type IntegrationCallbackReason = Schema.Schema.Type<typeof IntegrationCallbackReasonSchema>;

export const BeginIntegrationPayloadSchema = Schema.Struct({
  provider: IntegrationProviderSchema,
  returnTo: Schema.optional(Schema.String),
});

export const BegunIntegrationSchema = Schema.Struct({
  authorizeUrl: Schema.String,
});

export const IntegrationConnectionSchema = Schema.Struct({
  id: Schema.String,
  provider: IntegrationProviderSchema,
  toolkitSlug: Schema.String,
  accountLabel: Schema.NullOr(Schema.String),
  tokenExpiresAt: Schema.NullOr(Schema.String),
  needsReauthentication: Schema.Boolean,
  sharedWithComposio: Schema.Boolean,
  createdAt: Schema.String,
});
export type IntegrationConnection = Schema.Schema.Type<typeof IntegrationConnectionSchema>;
