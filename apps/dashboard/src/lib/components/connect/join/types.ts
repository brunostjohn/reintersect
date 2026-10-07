import type { Option } from "effect";

export interface SlackInstallChannel {
  readonly id: string;
  readonly name: string;
  readonly isPrivate: boolean;
  readonly isMember: boolean;
  readonly memberCount?: number | undefined;
}

export interface SlackInstallation {
  readonly slackTeamName: string;
  readonly slackTeamIconUrl: string | null;
}

export type DiscordChannelKind = "text" | "announcement" | "forum" | "media";

export type DiscordChannelPermission =
  | "SendMessages"
  | "SendMessagesInThreads"
  | "CreatePublicThreads"
  | "ReadMessageHistory"
  | "AddReactions"
  | "ManageWebhooks"
  | "EmbedLinks"
  | "PinMessages";

export interface DiscordForumTag {
  readonly id: string;
  readonly name: string;
  readonly moderated: boolean;
}

export interface DiscordInstallChannel {
  readonly id: string;
  readonly name: string;
  readonly kind: DiscordChannelKind;
  readonly private: boolean;
  readonly missing: ReadonlyArray<DiscordChannelPermission>;
  readonly requireTag: boolean;
  readonly tags: ReadonlyArray<DiscordForumTag>;
  readonly connectedElsewhere: boolean;
}

export interface DiscordInstallCategory {
  readonly id: string | null;
  readonly name: string | null;
  readonly channels: ReadonlyArray<DiscordInstallChannel>;
}

export interface DiscordInstallation {
  readonly guildName: string;
  readonly guildIconUrl: string | null;
}

export interface DiscordChannelChoice {
  readonly channelId: string;
  readonly kind: DiscordChannelKind;
  readonly defaultTagId: Option.Option<string>;
}

export interface ChosenChannel {
  readonly channelName: string;
  readonly readOnlyUrl: string;
}

export type ChosenChannelPlace =
  | { readonly provider: "slack" }
  | { readonly provider: "discord"; readonly kind: DiscordChannelKind };

export interface ReintersectViewer {
  readonly workspaceName: string;
}
