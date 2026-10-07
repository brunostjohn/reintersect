import type { ConnectChatChannelKind } from "@reintersect/database/generatedClient";
import type {
  DiscordChannelPermission,
  DiscordCommandInteraction,
  DiscordComponentInteraction,
  DiscordForumTagOption,
} from "@reintersect/effect/schema";
import type { DiscordRole } from "@reintersect/effect/services";
import type { Option } from "effect";

export interface DiscordGuildMemberAccess {
  readonly userId: string;
  readonly roleIds: ReadonlyArray<string>;
}

export interface DiscordGuildAccess {
  readonly guildId: string;
  readonly ownerId: Option.Option<string>;
  readonly roles: ReadonlyArray<Pick<DiscordRole, "id" | "permissions">>;
  readonly bot: DiscordGuildMemberAccess;
  readonly installer: Option.Option<DiscordGuildMemberAccess>;
}

export interface ClassifiedDiscordChannel {
  readonly id: string;
  readonly name: string;
  readonly kind: ConnectChatChannelKind;
  readonly private: boolean;
  readonly missing: ReadonlyArray<DiscordChannelPermission>;
  readonly requireTag: boolean;
  readonly tags: ReadonlyArray<DiscordForumTagOption>;
  readonly categoryId: Option.Option<string>;
  readonly position: number;
}

export interface ChosenDiscordChannel {
  readonly id: string;
  readonly name: string;
  readonly kind: ConnectChatChannelKind;
  readonly private: boolean;
  readonly defaultTagId: Option.Option<string>;
}

export interface DiscordConnectInstallation {
  readonly id: string;
  readonly externalWorkspaceId: string;
  readonly externalWorkspaceName: string;
  readonly externalWorkspaceIconUrl: string | null;
  readonly appId: string;
}

export interface DiscordNoticeNames {
  readonly workspaceName: string;
  readonly circleName: string;
}

export interface DiscordNoticeChannel {
  readonly peerId: string;
  readonly guildId: string;
  readonly channelId: string;
  readonly kind: ConnectChatChannelKind;
}

export interface DiscordInteractionOrigin {
  readonly guildId: string;
  readonly channelId: string;
  readonly userId: string;
  readonly permissions: bigint;
}

export interface AcceptedDiscordInteraction {
  readonly interaction: DiscordCommandInteraction | DiscordComponentInteraction;
  readonly origin: DiscordInteractionOrigin;
}
