import { Schema } from "effect";

export const AppSigningKeyVariable = Schema.Literal(
  "APP_DISPATCH_HMAC_KEY",
  "APP_RUNTIME_CALLBACK_KEY",
  "REINTERSECT_APP_JWT_PRIVATE_KEY",
);
export type AppSigningKeyVariable = typeof AppSigningKeyVariable.Type;

export class AppSigningConfigurationError extends Schema.TaggedError<AppSigningConfigurationError>()(
  "AppSigningConfigurationError",
  {
    variable: AppSigningKeyVariable,
    reason: Schema.Literal("Missing", "Malformed"),
  },
) {}

export class AppWebhookSecretInvalidError extends Schema.TaggedError<AppWebhookSecretInvalidError>()(
  "AppWebhookSecretInvalidError",
  {},
) {}

export const AppSignatureFailure = Schema.Literal(
  "MissingHeaders",
  "InvalidTimestamp",
  "TimestampOutsideTolerance",
  "SignatureMismatch",
);
export type AppSignatureFailure = typeof AppSignatureFailure.Type;

export class AppWebhookSignatureError extends Schema.TaggedError<AppWebhookSignatureError>()(
  "AppWebhookSignatureError",
  { reason: AppSignatureFailure },
) {}

export const AppDispatchDirection = Schema.Literal("dispatch", "callback");
export type AppDispatchDirection = typeof AppDispatchDirection.Type;

export class AppDispatchSignatureError extends Schema.TaggedError<AppDispatchSignatureError>()(
  "AppDispatchSignatureError",
  { direction: AppDispatchDirection, reason: AppSignatureFailure },
) {}

export const AppTokenKind = Schema.Literal("call", "install", "interaction");
export type AppTokenKind = typeof AppTokenKind.Type;

export const AppTokenFailure = Schema.Literal(
  "Malformed",
  "UnsupportedAlgorithm",
  "WrongType",
  "UnknownKey",
  "SignatureMismatch",
  "InvalidClaims",
  "IssuerMismatch",
  "AudienceMismatch",
  "Expired",
  "NotYetValid",
);
export type AppTokenFailure = typeof AppTokenFailure.Type;

export class AppTokenInvalidError extends Schema.TaggedError<AppTokenInvalidError>()(
  "AppTokenInvalidError",
  { kind: AppTokenKind, reason: AppTokenFailure },
) {}
