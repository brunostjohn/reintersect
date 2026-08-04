import { Schema } from "effect";

export class UserModelCredentialsAdapterNotFoundCause extends Schema.TaggedError<UserModelCredentialsAdapterNotFoundCause>(
  "UserModelCredentialsAdapterNotFoundCause",
)("UserModelCredentialsAdapterNotFoundCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export const UserModelCredentialsAdapterErrorCause = Schema.Union(
  UserModelCredentialsAdapterNotFoundCause,
);
export type UserModelCredentialsAdapterErrorCause = Schema.Schema.Type<
  typeof UserModelCredentialsAdapterErrorCause
>;

export class UserModelCredentialsAdapterError extends Schema.TaggedError<UserModelCredentialsAdapterError>(
  "UserModelCredentialsAdapterError",
)("UserModelCredentialsAdapterError", {
  cause: UserModelCredentialsAdapterErrorCause,
}) {}
