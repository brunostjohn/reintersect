import { Schema } from "effect";

export class ModelOauthInvalidGrant extends Schema.TaggedError<ModelOauthInvalidGrant>(
  "ModelOauthInvalidGrant",
)("ModelOauthInvalidGrant", {}) {}

export class ModelOauthGrantRejected extends Schema.TaggedError<ModelOauthGrantRejected>(
  "ModelOauthGrantRejected",
)("ModelOauthGrantRejected", {}) {}

export class ModelOauthSessionExpired extends Schema.TaggedError<ModelOauthSessionExpired>(
  "ModelOauthSessionExpired",
)("ModelOauthSessionExpired", {}) {}

export class ModelOauthProviderUnreachable extends Schema.TaggedError<ModelOauthProviderUnreachable>(
  "ModelOauthProviderUnreachable",
)("ModelOauthProviderUnreachable", {}) {}

export const ModelOauthError = Schema.Union(
  ModelOauthInvalidGrant,
  ModelOauthGrantRejected,
  ModelOauthSessionExpired,
  ModelOauthProviderUnreachable,
);

export type ModelOauthError = Schema.Schema.Type<typeof ModelOauthError>;
