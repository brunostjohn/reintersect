import { Schema } from "effect";

export const DiscordOperation = Schema.Literal(
  "exchangeInstallCode",
  "currentUser",
  "revokeToken",
  "guild",
  "guildChannels",
  "activeThreads",
  "archivedThreads",
  "messages",
  "message",
  "members",
  "createMessage",
  "leaveGuild",
);

export type DiscordOperation = Schema.Schema.Type<typeof DiscordOperation>;

export const DiscordCredential = Schema.Literal("clientId", "clientSecret", "botToken");

export type DiscordCredential = Schema.Schema.Type<typeof DiscordCredential>;

export const DiscordRequestReason = Schema.Literal(
  "unauthorized",
  "forbidden",
  "notFound",
  "rateLimited",
  "invalidRequest",
  "unavailable",
);

export type DiscordRequestReason = Schema.Schema.Type<typeof DiscordRequestReason>;

export class DiscordNotConfiguredError extends Schema.TaggedError<DiscordNotConfiguredError>()(
  "DiscordNotConfiguredError",
  { credential: DiscordCredential },
) {}

export class DiscordRequestError extends Schema.TaggedError<DiscordRequestError>()(
  "DiscordRequestError",
  {
    operation: DiscordOperation,
    reason: DiscordRequestReason,
    status: Schema.NullOr(Schema.Number),
    code: Schema.NullOr(Schema.Number),
  },
) {}

export const DiscordError = Schema.Union(DiscordNotConfiguredError, DiscordRequestError);

export type DiscordError = Schema.Schema.Type<typeof DiscordError>;
