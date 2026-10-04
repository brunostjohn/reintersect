import { Schema } from "effect";

export class DiscordInstallHandoffInvalidError extends Schema.TaggedError<DiscordInstallHandoffInvalidError>()(
  "DiscordInstallHandoffInvalidError",
  {},
) {}

export class DiscordAnnounceMissingAccessError extends Schema.TaggedError<DiscordAnnounceMissingAccessError>()(
  "DiscordAnnounceMissingAccessError",
  {},
) {}

export class DiscordAnnounceChannelGoneError extends Schema.TaggedError<DiscordAnnounceChannelGoneError>()(
  "DiscordAnnounceChannelGoneError",
  {},
) {}

export class DiscordJoinNotFoundError extends Schema.TaggedError<DiscordJoinNotFoundError>()(
  "DiscordJoinNotFoundError",
  {},
) {}

export class DiscordJoinLinkOffError extends Schema.TaggedError<DiscordJoinLinkOffError>()(
  "DiscordJoinLinkOffError",
  {},
) {}

export class DiscordJoinNoDiscordAccountError extends Schema.TaggedError<DiscordJoinNoDiscordAccountError>()(
  "DiscordJoinNoDiscordAccountError",
  {},
) {}

export class DiscordJoinNotOnListError extends Schema.TaggedError<DiscordJoinNotOnListError>()(
  "DiscordJoinNotOnListError",
  { adminName: Schema.String },
) {}
