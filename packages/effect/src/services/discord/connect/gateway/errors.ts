import { Schema } from "effect";

export const DiscordGatewayFatalCloseReason = Schema.Literal(
  "authenticationFailed",
  "invalidShard",
  "shardingRequired",
  "invalidApiVersion",
  "invalidIntents",
  "disallowedIntents",
);

export type DiscordGatewayFatalCloseReason = Schema.Schema.Type<
  typeof DiscordGatewayFatalCloseReason
>;

export class DiscordGatewayFatalCloseError extends Schema.TaggedError<DiscordGatewayFatalCloseError>()(
  "DiscordGatewayFatalCloseError",
  { code: Schema.Number, reason: DiscordGatewayFatalCloseReason },
) {}

export class DiscordGatewayConnectError extends Schema.TaggedError<DiscordGatewayConnectError>()(
  "DiscordGatewayConnectError",
  { reason: Schema.Literal("timeout", "failed"), message: Schema.String },
) {}

export class DiscordGatewayOverflowError extends Schema.TaggedError<DiscordGatewayOverflowError>()(
  "DiscordGatewayOverflowError",
  { capacity: Schema.Number },
) {}

export class DiscordGatewaySendError extends Schema.TaggedError<DiscordGatewaySendError>()(
  "DiscordGatewaySendError",
  { operation: Schema.Literal("requestGuildMembers"), message: Schema.String },
) {}
