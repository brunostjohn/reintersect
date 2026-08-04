import { Schema } from "effect";

export class UserModelCredentialsProviderStateNotFoundCause extends Schema.TaggedError<UserModelCredentialsProviderStateNotFoundCause>(
  "UserModelCredentialsProviderStateNotFoundCause",
)("UserModelCredentialsProviderStateNotFoundCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export const UserModelCredentialsProviderErrorCause = Schema.Union(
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
