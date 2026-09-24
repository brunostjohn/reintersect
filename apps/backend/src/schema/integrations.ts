import { IntegrationProviderSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";

export type { IntegrationProviderValue } from "@reintersect/effect/schema";
export { IntegrationProviderSchema };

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

export const WorkspaceLinearEmojiSchema = Schema.Struct({
  present: Schema.Boolean,
});
