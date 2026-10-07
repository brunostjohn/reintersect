import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export class ConnectDisabledError extends Schema.TaggedError<ConnectDisabledError>()(
  "ConnectDisabledError",
  {},
) {}

export class ConnectConnectionNotFoundError extends Schema.TaggedError<ConnectConnectionNotFoundError>()(
  "ConnectConnectionNotFoundError",
  {},
) {}

export class ConnectPeerNotFoundError extends Schema.TaggedError<ConnectPeerNotFoundError>()(
  "ConnectPeerNotFoundError",
  {},
) {}

export class ConnectInviteInvalidError extends Schema.TaggedError<ConnectInviteInvalidError>()(
  "ConnectInviteInvalidError",
  { reason: Schema.Literal("expired", "consumed", "unknown") },
) {}

export class ConnectLinkInvalidError extends Schema.TaggedError<ConnectLinkInvalidError>()(
  "ConnectLinkInvalidError",
  {},
) {}

export class ConnectViewItemNotFoundError extends Schema.TaggedError<ConnectViewItemNotFoundError>()(
  "ConnectViewItemNotFoundError",
  { kind: Schema.Literal("conversation", "reply") },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export class ConnectViewSignInRequiredError extends Schema.TaggedError<ConnectViewSignInRequiredError>()(
  "ConnectViewSignInRequiredError",
  {},
  HttpApiSchema.annotations({ status: 401 }),
) {}

export class ConnectViewNotOnRosterError extends Schema.TaggedError<ConnectViewNotOnRosterError>()(
  "ConnectViewNotOnRosterError",
  { displayName: Schema.String },
  HttpApiSchema.annotations({ status: 403 }),
) {}

export class ConnectPeerStateError extends Schema.TaggedError<ConnectPeerStateError>()(
  "ConnectPeerStateError",
  { expected: Schema.String },
) {}

export class ConnectCircleReadOnlyError extends Schema.TaggedError<ConnectCircleReadOnlyError>()(
  "ConnectCircleReadOnlyError",
  {},
) {}

export class ConnectAlreadyConnectedError extends Schema.TaggedError<ConnectAlreadyConnectedError>()(
  "ConnectAlreadyConnectedError",
  {},
) {}

export class ConnectCircleNotExternalError extends Schema.TaggedError<ConnectCircleNotExternalError>()(
  "ConnectCircleNotExternalError",
  {},
  HttpApiSchema.annotations({ status: 409 }),
) {}

export class ConnectConversionUnavailableError extends Schema.TaggedError<ConnectConversionUnavailableError>()(
  "ConnectConversionUnavailableError",
  {},
  HttpApiSchema.annotations({ status: 409 }),
) {}

export class ConnectConversionClosedError extends Schema.TaggedError<ConnectConversionClosedError>()(
  "ConnectConversionClosedError",
  {},
) {}

export class ConnectSlackChannelUnavailableError extends Schema.TaggedError<ConnectSlackChannelUnavailableError>()(
  "ConnectSlackChannelUnavailableError",
  {
    reason: Schema.Literal(
      "not_found",
      "archived",
      "not_in_channel",
      "private_not_joined",
      "connected_elsewhere",
    ),
  },
) {}

export class ConnectSlackInstallationRevokedError extends Schema.TaggedError<ConnectSlackInstallationRevokedError>()(
  "ConnectSlackInstallationRevokedError",
  {},
) {}

export class ConnectDiscordHandoffInvalidError extends Schema.TaggedError<ConnectDiscordHandoffInvalidError>()(
  "ConnectDiscordHandoffInvalidError",
  {},
  HttpApiSchema.annotations({ status: 404 }),
) {}

export class ConnectDiscordInstallationRevokedError extends Schema.TaggedError<ConnectDiscordInstallationRevokedError>()(
  "ConnectDiscordInstallationRevokedError",
  {},
  HttpApiSchema.annotations({ status: 410 }),
) {}

export class ConnectDiscordChannelUnavailableError extends Schema.TaggedError<ConnectDiscordChannelUnavailableError>()(
  "ConnectDiscordChannelUnavailableError",
  {
    reason: Schema.Literal(
      "not_found",
      "missing_permissions",
      "tag_required",
      "webhook_limit",
      "connected_elsewhere",
    ),
  },
  HttpApiSchema.annotations({ status: 409 }),
) {}

export const ConnectError = Schema.Union(
  ConnectDisabledError,
  ConnectConnectionNotFoundError,
  ConnectPeerNotFoundError,
  ConnectInviteInvalidError,
  ConnectLinkInvalidError,
  ConnectViewItemNotFoundError,
  ConnectViewSignInRequiredError,
  ConnectViewNotOnRosterError,
  ConnectPeerStateError,
  ConnectCircleReadOnlyError,
  ConnectAlreadyConnectedError,
  ConnectCircleNotExternalError,
  ConnectConversionUnavailableError,
  ConnectConversionClosedError,
  ConnectSlackChannelUnavailableError,
  ConnectSlackInstallationRevokedError,
  ConnectDiscordHandoffInvalidError,
  ConnectDiscordInstallationRevokedError,
  ConnectDiscordChannelUnavailableError,
);

export type ConnectError = Schema.Schema.Type<typeof ConnectError>;
