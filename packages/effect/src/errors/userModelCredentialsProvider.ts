import { Schema } from "effect";
import { RedisError } from "#errors/redis";

export class UserModelCredentialsProviderDBConnectionCause extends Schema.TaggedError<UserModelCredentialsProviderDBConnectionCause>(
  "UserModelCredentialsProviderDBConnectionCause",
)("UserModelCredentialsProviderDBConnectionCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class UserModelCredentialsNotFoundCause extends Schema.TaggedError<UserModelCredentialsNotFoundCause>(
  "UserModelCredentialsNotFoundCause",
)("UserModelCredentialsNotFoundCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class UserModelCredentialsInvalidCredentialsTypeCause extends Schema.TaggedError<UserModelCredentialsInvalidCredentialsTypeCause>(
  "UserModelCredentialsInvalidCredentialsTypeCause",
)("UserModelCredentialsInvalidCredentialsTypeCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class UserModelCredentialsFailedToGeneratePKCECause extends Schema.TaggedError<UserModelCredentialsFailedToGeneratePKCECause>(
  "UserModelCredentialsFailedToGeneratePKCECause",
)("UserModelCredentialsFailedToGeneratePKCECause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class UserModelCredentialsRedisCause extends Schema.TaggedError<UserModelCredentialsRedisCause>(
  "UserModelCredentialsRedisCause",
)("UserModelCredentialsRedisCause", {
  originalError: Schema.Option(RedisError),
}) {}

export class UserModelCredentialsProviderStateNotFoundCause extends Schema.TaggedError<UserModelCredentialsProviderStateNotFoundCause>(
  "UserModelCredentialsProviderStateNotFoundCause",
)("UserModelCredentialsProviderStateNotFoundCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export const UserModelCredentialsProviderErrorCause = Schema.Union(
  UserModelCredentialsProviderDBConnectionCause,
  UserModelCredentialsNotFoundCause,
  UserModelCredentialsInvalidCredentialsTypeCause,
  UserModelCredentialsFailedToGeneratePKCECause,
  UserModelCredentialsRedisCause,
  UserModelCredentialsProviderStateNotFoundCause,
);
export type UserModelCredentialsProviderErrorCause = Schema.Schema.Type<
  typeof UserModelCredentialsProviderErrorCause
>;

export class UserModelCredentialsProviderError extends Schema.TaggedError<UserModelCredentialsProviderError>(
  "UserModelCredentialsProviderError",
)("UserModelCredentialsProviderError", {
  cause: UserModelCredentialsProviderErrorCause,
}) {}
