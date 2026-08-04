import { Schema } from "effect";

export class UserModelCredentialsAdapterFailedToBuildAuthorizeUrlCause extends Schema.TaggedError<UserModelCredentialsAdapterFailedToBuildAuthorizeUrlCause>(
  "UserModelCredentialsAdapterFailedToBuildAuthorizeUrlCause",
)("UserModelCredentialsAdapterFailedToBuildAuthorizeUrlCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class UserModelCredentialsAdapterStateMismatchCause extends Schema.TaggedError<UserModelCredentialsAdapterStateMismatchCause>(
  "UserModelCredentialsAdapterStateMismatchCause",
)("UserModelCredentialsAdapterStateMismatchCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class UserModelCredentialsAdapterMissingCodeCause extends Schema.TaggedError<UserModelCredentialsAdapterMissingCodeCause>(
  "UserModelCredentialsAdapterMissingCodeCause",
)("UserModelCredentialsAdapterMissingCodeCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class UserModelCredentialsAdapterSetupFailedCause extends Schema.TaggedError<UserModelCredentialsAdapterSetupFailedCause>(
  "UserModelCredentialsAdapterSetupFailedCause",
)("UserModelCredentialsAdapterSetupFailedCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class UserModelCredentialsAdapterInvalidCredentialsTypeCause extends Schema.TaggedError<UserModelCredentialsAdapterInvalidCredentialsTypeCause>(
  "UserModelCredentialsAdapterInvalidCredentialsTypeCause",
)("UserModelCredentialsAdapterInvalidCredentialsTypeCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class UserModelCredentialsAdapterFailedToParseCallbackUrlCause extends Schema.TaggedError<UserModelCredentialsAdapterFailedToParseCallbackUrlCause>(
  "UserModelCredentialsAdapterFailedToParseCallbackUrlCause",
)("UserModelCredentialsAdapterFailedToParseCallbackUrlCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class UserModelCredentialsAdapterFailedToParseTokenResponseCause extends Schema.TaggedError<UserModelCredentialsAdapterFailedToParseTokenResponseCause>(
  "UserModelCredentialsAdapterFailedToParseTokenResponseCause",
)("UserModelCredentialsAdapterFailedToParseTokenResponseCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class UserModelCredentialsAdapterFailedToExecuteRequestCause extends Schema.TaggedError<UserModelCredentialsAdapterFailedToExecuteRequestCause>(
  "UserModelCredentialsAdapterFailedToExecuteRequestCause",
)("UserModelCredentialsAdapterFailedToExecuteRequestCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class UserModelCredentialsAdapterFailedToResponseCause extends Schema.TaggedError<UserModelCredentialsAdapterFailedToResponseCause>(
  "UserModelCredentialsAdapterFailedToResponseCause",
)("UserModelCredentialsAdapterFailedToResponseCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class UserModelCredentialsAdapterFailedToCreateBodyCause extends Schema.TaggedError<UserModelCredentialsAdapterFailedToCreateBodyCause>(
  "UserModelCredentialsAdapterFailedToCreateBodyCause",
)("UserModelCredentialsAdapterFailedToCreateBodyCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class UserModelCredentialsAdapterNotFoundCause extends Schema.TaggedError<UserModelCredentialsAdapterNotFoundCause>(
  "UserModelCredentialsAdapterNotFoundCause",
)("UserModelCredentialsAdapterNotFoundCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class UserModelCredentialsAdapterDeviceAuthUnavailableCause extends Schema.TaggedError<UserModelCredentialsAdapterDeviceAuthUnavailableCause>(
  "UserModelCredentialsAdapterDeviceAuthUnavailableCause",
)("UserModelCredentialsAdapterDeviceAuthUnavailableCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class UserModelCredentialsAdapterDeviceCodeExpiredCause extends Schema.TaggedError<UserModelCredentialsAdapterDeviceCodeExpiredCause>(
  "UserModelCredentialsAdapterDeviceCodeExpiredCause",
)("UserModelCredentialsAdapterDeviceCodeExpiredCause", {
  originalError: Schema.Option(Schema.Unknown),
}) {}

export const UserModelCredentialsAdapterErrorCause = Schema.Union(
  UserModelCredentialsAdapterFailedToBuildAuthorizeUrlCause,
  UserModelCredentialsAdapterStateMismatchCause,
  UserModelCredentialsAdapterMissingCodeCause,
  UserModelCredentialsAdapterSetupFailedCause,
  UserModelCredentialsAdapterInvalidCredentialsTypeCause,
  UserModelCredentialsAdapterFailedToParseCallbackUrlCause,
  UserModelCredentialsAdapterFailedToParseTokenResponseCause,
  UserModelCredentialsAdapterFailedToExecuteRequestCause,
  UserModelCredentialsAdapterFailedToResponseCause,
  UserModelCredentialsAdapterFailedToCreateBodyCause,
  UserModelCredentialsAdapterNotFoundCause,
  UserModelCredentialsAdapterDeviceAuthUnavailableCause,
  UserModelCredentialsAdapterDeviceCodeExpiredCause,
);
export type UserModelCredentialsAdapterErrorCause = Schema.Schema.Type<
  typeof UserModelCredentialsAdapterErrorCause
>;

export class UserModelCredentialsAdapterError extends Schema.TaggedError<UserModelCredentialsAdapterError>(
  "UserModelCredentialsAdapterError",
)("UserModelCredentialsAdapterError", {
  cause: UserModelCredentialsAdapterErrorCause,
}) {}
