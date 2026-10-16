import { Match, Schema } from "effect";

export const AppDeliveryClassName = Schema.Literal("interactive", "lifecycle");

export class AppDeliveryInstallUnavailableError extends Schema.TaggedError<AppDeliveryInstallUnavailableError>()(
  "AppDeliveryInstallUnavailableError",
  {
    installId: Schema.String,
    reason: Schema.Literal("NotFound", "Inactive", "AppArchived"),
  },
) {}

export class AppEndpointMissingError extends Schema.TaggedError<AppEndpointMissingError>()(
  "AppEndpointMissingError",
  { appId: Schema.String },
) {}

export class AppEndpointBlockedError extends Schema.TaggedError<AppEndpointBlockedError>()(
  "AppEndpointBlockedError",
  { appId: Schema.String },
) {}

export class AppDevServerOfflineError extends Schema.TaggedError<AppDevServerOfflineError>()(
  "AppDevServerOfflineError",
  { installId: Schema.String },
) {}

export class AppHostedRuntimeUnavailableError extends Schema.TaggedError<AppHostedRuntimeUnavailableError>()(
  "AppHostedRuntimeUnavailableError",
  { appId: Schema.String },
) {}

export class AppInstallConfigUnreadableError extends Schema.TaggedError<AppInstallConfigUnreadableError>()(
  "AppInstallConfigUnreadableError",
  { installId: Schema.String },
) {}

export class AppSigningKeyUnavailableError extends Schema.TaggedError<AppSigningKeyUnavailableError>()(
  "AppSigningKeyUnavailableError",
  { appId: Schema.String, reason: Schema.Literal("Missing", "Unreadable") },
) {}

export class AppDeliveryTimeoutError extends Schema.TaggedError<AppDeliveryTimeoutError>()(
  "AppDeliveryTimeoutError",
  { deliveryClass: AppDeliveryClassName },
) {}

export class AppDeliveryUnreachableError extends Schema.TaggedError<AppDeliveryUnreachableError>()(
  "AppDeliveryUnreachableError",
  {},
) {}

export class AppDeliveryStatusError extends Schema.TaggedError<AppDeliveryStatusError>()(
  "AppDeliveryStatusError",
  { status: Schema.Number },
) {}

export const AppDeliveryResponseInvalidReason = Schema.Literal(
  "TooLarge",
  "NotJson",
  "SchemaMismatch",
  "UnexpectedDeferral",
);
export type AppDeliveryResponseInvalidReason = typeof AppDeliveryResponseInvalidReason.Type;

export class AppDeliveryResponseInvalidError extends Schema.TaggedError<AppDeliveryResponseInvalidError>()(
  "AppDeliveryResponseInvalidError",
  { reason: AppDeliveryResponseInvalidReason },
) {}

export const AppDeliverySendError = Schema.Union(
  AppEndpointMissingError,
  AppEndpointBlockedError,
  AppDevServerOfflineError,
  AppHostedRuntimeUnavailableError,
  AppSigningKeyUnavailableError,
  AppInstallConfigUnreadableError,
  AppDeliveryTimeoutError,
  AppDeliveryUnreachableError,
  AppDeliveryResponseInvalidError,
);
export type AppDeliverySendError = typeof AppDeliverySendError.Type;

export const AppInteractiveDeliveryError = Schema.Union(
  AppDeliveryInstallUnavailableError,
  AppDeliverySendError,
  AppDeliveryStatusError,
);
export type AppInteractiveDeliveryError = typeof AppInteractiveDeliveryError.Type;

export const APP_DELIVERY_FAILURE_CODES = [
  "install_unavailable",
  "endpoint_missing",
  "endpoint_blocked",
  "dev_server_offline",
  "hosted_unavailable",
  "signing_key_unavailable",
  "install_config_unreadable",
  "timeout",
  "unreachable",
  "http_status",
  "response_too_large",
  "response_not_json",
  "response_invalid",
  "unexpected_deferral",
  "gone",
  "install_revoked",
  "app_archived",
  "attempts_exhausted",
] as const;
export type AppDeliveryFailureCode = (typeof APP_DELIVERY_FAILURE_CODES)[number];

const RESPONSE_INVALID_CODES = {
  TooLarge: "response_too_large",
  NotJson: "response_not_json",
  SchemaMismatch: "response_invalid",
  UnexpectedDeferral: "unexpected_deferral",
} as const satisfies Record<AppDeliveryResponseInvalidReason, AppDeliveryFailureCode>;

const FAILURE_CODES = {
  AppDeliveryInstallUnavailableError: "install_unavailable",
  AppEndpointMissingError: "endpoint_missing",
  AppEndpointBlockedError: "endpoint_blocked",
  AppDevServerOfflineError: "dev_server_offline",
  AppHostedRuntimeUnavailableError: "hosted_unavailable",
  AppSigningKeyUnavailableError: "signing_key_unavailable",
  AppInstallConfigUnreadableError: "install_config_unreadable",
  AppDeliveryTimeoutError: "timeout",
  AppDeliveryUnreachableError: "unreachable",
  AppDeliveryStatusError: "http_status",
} as const satisfies Record<
  Exclude<AppInteractiveDeliveryError["_tag"], "AppDeliveryResponseInvalidError">,
  AppDeliveryFailureCode
>;

export const appDeliveryFailureCode = (error: AppInteractiveDeliveryError) =>
  Match.value(error).pipe(
    Match.tag("AppDeliveryResponseInvalidError", ({ reason }) => RESPONSE_INVALID_CODES[reason]),
    Match.orElse(({ _tag }) => FAILURE_CODES[_tag]),
  );
