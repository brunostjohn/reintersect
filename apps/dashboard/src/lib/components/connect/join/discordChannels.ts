import type {
  DiscordChannelChoice,
  DiscordChannelKind,
  DiscordChannelPermission,
  DiscordInstallCategory,
  DiscordInstallChannel,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";

const FORUM_LIKE_KINDS: ReadonlyArray<DiscordChannelKind> = ["forum", "media"];

const PERMISSION_LABELS: Record<DiscordChannelPermission, () => string> = {
  SendMessages: m.connect_discord_permission_send_messages,
  SendMessagesInThreads: m.connect_discord_permission_send_messages_in_threads,
  CreatePublicThreads: m.connect_discord_permission_create_public_threads,
  ReadMessageHistory: m.connect_discord_permission_read_message_history,
  AddReactions: m.connect_discord_permission_add_reactions,
  ManageWebhooks: m.connect_discord_permission_manage_webhooks,
  EmbedLinks: m.connect_discord_permission_embed_links,
  PinMessages: m.connect_discord_permission_pin_messages,
};

const FORUM_PERMISSION_LABELS: Partial<Record<DiscordChannelPermission, () => string>> = {
  SendMessages: m.connect_discord_permission_create_posts,
  SendMessagesInThreads: m.connect_discord_permission_send_messages_in_posts,
};

export const isForumLikeKind = (kind: DiscordChannelKind) => Array.contains(FORUM_LIKE_KINDS, kind);

export const discordUsableTags = (channel: DiscordInstallChannel) =>
  isForumLikeKind(channel.kind) ? Array.filter(channel.tags, (tag) => !tag.moderated) : [];

const permissionLabel = (permission: DiscordChannelPermission, kind: DiscordChannelKind) => {
  const forumLabel = isForumLikeKind(kind) ? FORUM_PERMISSION_LABELS[permission] : undefined;

  return (forumLabel ?? PERMISSION_LABELS[permission])();
};

const missingPermissionHint = (channel: DiscordInstallChannel) =>
  Option.map(Array.head(channel.missing), (first) => {
    const permission = permissionLabel(first, channel.kind);
    const count = channel.missing.length - 1;

    return count === 0
      ? m.connect_discord_picker_missing_permission({ permission })
      : m.connect_discord_picker_missing_permissions({ permission, count });
  });

export const discordChannelHint = (channel: DiscordInstallChannel) => {
  if (channel.connectedElsewhere)
    return Option.some(m.connect_discord_picker_connected_elsewhere());
  if (Array.isNonEmptyReadonlyArray(channel.missing)) return missingPermissionHint(channel);
  if (channel.requireTag && !Array.isNonEmptyReadonlyArray(discordUsableTags(channel))) {
    return Option.some(m.connect_discord_picker_no_usable_tag());
  }

  return Option.none();
};

export interface DiscordChoiceOptions {
  readonly channel: DiscordInstallChannel;
  readonly tagId: string | undefined;
}

export const discordChoice = ({ channel, tagId }: DiscordChoiceOptions) => {
  if (Option.isSome(discordChannelHint(channel))) return Option.none();

  const defaultTagId = Option.filter(Option.fromNullable(tagId), (id) =>
    Array.some(discordUsableTags(channel), (tag) => tag.id === id),
  );

  if (channel.requireTag && Option.isNone(defaultTagId)) return Option.none();

  return Option.some<DiscordChannelChoice>({
    channelId: channel.id,
    kind: channel.kind,
    defaultTagId,
  });
};

export const discordPickerCategories = (
  categories: ReadonlyArray<DiscordInstallCategory>,
  query: string,
) => {
  const needle = query.trim().replace(/^#/, "").toLowerCase();

  return Array.filterMap(categories, (category) => {
    const channels = Array.filter(category.channels, (channel) =>
      channel.name.toLowerCase().includes(needle),
    );

    return Array.isNonEmptyReadonlyArray(channels)
      ? Option.some({ ...category, channels })
      : Option.none();
  });
};
