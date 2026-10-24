import { Schema } from "effect";
import {
  ModelAccountConnectedPersonallyError,
  WorkspaceModelAccountLimitError,
} from "#errors/userModelCredentialsProvider";

export class ModelOauthInvalidGrant extends Schema.TaggedError<ModelOauthInvalidGrant>()(
  "ModelOauthInvalidGrant",
  {},
) {}

export class ModelOauthGrantRejected extends Schema.TaggedError<ModelOauthGrantRejected>()(
  "ModelOauthGrantRejected",
  {},
) {}

export class ModelOauthSessionExpired extends Schema.TaggedError<ModelOauthSessionExpired>()(
  "ModelOauthSessionExpired",
  {},
) {}

export class ModelOauthProviderUnreachable extends Schema.TaggedError<ModelOauthProviderUnreachable>()(
  "ModelOauthProviderUnreachable",
  {},
) {}

export const ModelOauthError = Schema.Union(
  ModelOauthInvalidGrant,
  ModelOauthGrantRejected,
  ModelOauthSessionExpired,
  ModelOauthProviderUnreachable,
  WorkspaceModelAccountLimitError,
  ModelAccountConnectedPersonallyError,
);

export type ModelOauthError = Schema.Schema.Type<typeof ModelOauthError>;
