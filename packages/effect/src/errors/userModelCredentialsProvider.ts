import { Schema } from "effect";
import { RedisError } from "#errors/redis";

export class UserModelCredentialsProviderDBConnectionCause extends Schema.TaggedError<UserModelCredentialsProviderDBConnectionCause>()(
  "UserModelCredentialsProviderDBConnectionCause",
  {
    originalError: Schema.Option(Schema.Unknown),
  },
) {}

export class UserModelCredentialsNotFoundCause extends Schema.TaggedError<UserModelCredentialsNotFoundCause>()(
  "UserModelCredentialsNotFoundCause",
  {
    originalError: Schema.Option(Schema.Unknown),
  },
) {}

export class UserModelCredentialsInvalidCredentialsTypeCause extends Schema.TaggedError<UserModelCredentialsInvalidCredentialsTypeCause>()(
  "UserModelCredentialsInvalidCredentialsTypeCause",
  {
    originalError: Schema.Option(Schema.Unknown),
  },
) {}

export class UserModelCredentialsFailedToGeneratePKCECause extends Schema.TaggedError<UserModelCredentialsFailedToGeneratePKCECause>()(
  "UserModelCredentialsFailedToGeneratePKCECause",
  {
    originalError: Schema.Option(Schema.Unknown),
  },
) {}

export class UserModelCredentialsRedisCause extends Schema.TaggedError<UserModelCredentialsRedisCause>()(
  "UserModelCredentialsRedisCause",
  {
    originalError: Schema.Option(RedisError),
  },
) {}

export class UserModelCredentialsProviderStateNotFoundCause extends Schema.TaggedError<UserModelCredentialsProviderStateNotFoundCause>()(
  "UserModelCredentialsProviderStateNotFoundCause",
  {
    originalError: Schema.Option(Schema.Unknown),
  },
) {}

export class UserModelCredentialsRefreshContendedCause extends Schema.TaggedError<UserModelCredentialsRefreshContendedCause>()(
  "UserModelCredentialsRefreshContendedCause",
  {
    originalError: Schema.Option(Schema.Unknown),
  },
) {}

export const UserModelCredentialsProviderErrorCause = Schema.Union(
  UserModelCredentialsProviderDBConnectionCause,
  UserModelCredentialsNotFoundCause,
  UserModelCredentialsInvalidCredentialsTypeCause,
  UserModelCredentialsFailedToGeneratePKCECause,
  UserModelCredentialsRedisCause,
  UserModelCredentialsProviderStateNotFoundCause,
  UserModelCredentialsRefreshContendedCause,
);
export type UserModelCredentialsProviderErrorCause = Schema.Schema.Type<
  typeof UserModelCredentialsProviderErrorCause
>;

export class UserModelCredentialsProviderError extends Schema.TaggedError<UserModelCredentialsProviderError>()(
  "UserModelCredentialsProviderError",
  {
    cause: UserModelCredentialsProviderErrorCause,
  },
) {}

export class WorkspaceModelAccountLimitError extends Schema.TaggedError<WorkspaceModelAccountLimitError>()(
  "WorkspaceModelAccountLimitError",
  {
    limit: Schema.Number,
  },
) {}

export class ModelAccountConnectedPersonallyError extends Schema.TaggedError<ModelAccountConnectedPersonallyError>()(
  "ModelAccountConnectedPersonallyError",
  {
    memberName: Schema.String,
  },
) {}
