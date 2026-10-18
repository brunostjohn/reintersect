import { ReintersectAppRuntimeCallbackEndpointSchema } from "@reintersect/api/apps/runtime";
import { Schema } from "effect";

export const RuntimeKeyVariable = Schema.Literal(
  "APP_DISPATCH_HMAC_KEY",
  "APP_RUNTIME_CALLBACK_KEY",
);
export type RuntimeKeyVariable = typeof RuntimeKeyVariable.Type;

const DispatchRejection = Schema.Literal(
  "MissingHeaders",
  "InvalidTimestamp",
  "TimestampOutsideTolerance",
  "SignatureMismatch",
);

export const EgressDenial = Schema.Literal(
  "Address",
  "Protocol",
  "Port",
  "Userinfo",
  "PrivateNetwork",
  "HostNotAllowed",
);
export type EgressDenial = typeof EgressDenial.Type;

export class RuntimeKeyMalformed extends Schema.TaggedError<RuntimeKeyMalformed>()(
  "RuntimeKeyMalformed",
  { variable: RuntimeKeyVariable },
) {}

export class RuntimeRouteNotFound extends Schema.TaggedError<RuntimeRouteNotFound>()(
  "RuntimeRouteNotFound",
  {},
) {}

export class DispatchUnauthorized extends Schema.TaggedError<DispatchUnauthorized>()(
  "DispatchUnauthorized",
  { reason: DispatchRejection },
) {}

export class DispatchTargetInvalid extends Schema.TaggedError<DispatchTargetInvalid>()(
  "DispatchTargetInvalid",
  {},
) {}

export class AppNotFound extends Schema.TaggedError<AppNotFound>()("AppNotFound", {}) {}

export class AppUnavailable extends Schema.TaggedError<AppUnavailable>()("AppUnavailable", {}) {}

export class AppBundleInvalid extends Schema.TaggedError<AppBundleInvalid>()("AppBundleInvalid", {
  reason: Schema.Literal("Missing", "Unreadable", "DigestMismatch"),
}) {}

export class BackendUnavailable extends Schema.TaggedError<BackendUnavailable>()(
  "BackendUnavailable",
  { endpoint: ReintersectAppRuntimeCallbackEndpointSchema },
) {}

export class EgressDenied extends Schema.TaggedError<EgressDenied>()("EgressDenied", {
  reason: EgressDenial,
}) {}

export class EgressInstallRequestInvalid extends Schema.TaggedError<EgressInstallRequestInvalid>()(
  "EgressInstallRequestInvalid",
  {},
) {}

export class EgressUpstreamFailed extends Schema.TaggedError<EgressUpstreamFailed>()(
  "EgressUpstreamFailed",
  {},
) {}
