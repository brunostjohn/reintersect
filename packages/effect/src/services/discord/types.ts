import type { RESTOptions } from "@discordjs/rest";
import type { Option, Schema } from "effect";
import type {
  DiscordAttachmentSchema,
  DiscordEmbedSchema,
  DiscordMessageReferenceSchema,
  DiscordMessageSchema,
  DiscordMessageSnapshotSchema,
  DiscordPollSchema,
  DiscordReactionSchema,
} from "./messageSchema";
import type {
  DiscordChannelSchema,
  DiscordCreatedMessageSchema,
  DiscordForumTagSchema,
  DiscordGuildEmojiSchema,
  DiscordGuildSchema,
  DiscordGuildSummarySchema,
  DiscordMemberSchema,
  DiscordPermissionOverwriteSchema,
  DiscordRoleSchema,
  DiscordThreadMetadataSchema,
  DiscordThreadSchema,
  DiscordUserSchema,
} from "./schema";

export type DiscordUser = Schema.Schema.Type<typeof DiscordUserSchema>;

export type DiscordRole = Schema.Schema.Type<typeof DiscordRoleSchema>;

export type DiscordGuildEmoji = Schema.Schema.Type<typeof DiscordGuildEmojiSchema>;

export type DiscordGuildSummary = Schema.Schema.Type<typeof DiscordGuildSummarySchema>;

export type DiscordGuild = Schema.Schema.Type<typeof DiscordGuildSchema>;

export type DiscordPermissionOverwrite = Schema.Schema.Type<
  typeof DiscordPermissionOverwriteSchema
>;

export type DiscordForumTag = Schema.Schema.Type<typeof DiscordForumTagSchema>;

export type DiscordChannel = Schema.Schema.Type<typeof DiscordChannelSchema>;

export type DiscordThreadMetadata = Schema.Schema.Type<typeof DiscordThreadMetadataSchema>;

export type DiscordThread = Schema.Schema.Type<typeof DiscordThreadSchema>;

export type DiscordMember = Schema.Schema.Type<typeof DiscordMemberSchema>;

export type DiscordAttachment = Schema.Schema.Type<typeof DiscordAttachmentSchema>;

export type DiscordEmbed = Schema.Schema.Type<typeof DiscordEmbedSchema>;

export type DiscordReaction = Schema.Schema.Type<typeof DiscordReactionSchema>;

export type DiscordMessageReference = Schema.Schema.Type<typeof DiscordMessageReferenceSchema>;

export type DiscordMessageSnapshot = Schema.Schema.Type<typeof DiscordMessageSnapshotSchema>;

export type DiscordPoll = Schema.Schema.Type<typeof DiscordPollSchema>;

export type DiscordMessage = Schema.Schema.Type<typeof DiscordMessageSchema>;

export type DiscordCreatedMessage = Schema.Schema.Type<typeof DiscordCreatedMessageSchema>;

export type DiscordThreadVisibility = "public" | "private";

export interface DiscordInstall {
  readonly guild: DiscordGuildSummary;
  readonly installerUserId: string;
}

export interface DiscordInstallUrlOptions {
  readonly state: string;
  readonly redirectUri: string;
}

export interface DiscordExchangeInstallCodeOptions {
  readonly code: string;
  readonly redirectUri: string;
}

export interface DiscordArchivedThreadsOptions {
  readonly channelId: string;
  readonly visibility: DiscordThreadVisibility;
}

export interface DiscordMessagesOptions {
  readonly channelId: string;
  readonly before?: string;
}

export interface DiscordMessageOptions {
  readonly channelId: string;
  readonly messageId: string;
}

export interface DiscordLinkButton {
  readonly label: string;
  readonly url: string;
}

export interface DiscordCreateMessageOptions {
  readonly channelId: string;
  readonly content: string;
  readonly components?: ReadonlyArray<DiscordLinkButton>;
}

export interface DiscordMessageUrlOptions {
  readonly guildId: string;
  readonly channelId: string;
  readonly messageId: string;
}

export interface DiscordGuildIconUrlOptions {
  readonly cdnBaseUrl: string;
  readonly guildId: string;
  readonly icon: Option.Option<string>;
}

export interface DiscordUserAvatarUrlOptions {
  readonly cdnBaseUrl: string;
  readonly userId: string;
  readonly avatar: Option.Option<string>;
}

export interface DiscordEmojiUrlOptions {
  readonly cdnBaseUrl: string;
  readonly id: string;
  readonly animated: boolean;
}

export interface DiscordTransportShape {
  readonly makeRequest: RESTOptions["makeRequest"];
}
