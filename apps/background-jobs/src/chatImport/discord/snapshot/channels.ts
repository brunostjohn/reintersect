import type { ChatImportChannelKind } from "@reintersect/chat-import";
import type { DiscordChannel, DiscordGuild } from "@reintersect/effect/services";
import type { SnapshotChannelRow } from "#chatImport/channels";
import type { DiscordChannelAccess, ImportedChannel } from "#chatImport/discord/snapshot/types";
import type { GuildPermissions, Viewer } from "#chatImport/discord/snapshot/visibility";
import { snowflakeToMs } from "@reintersect/discord-export";
import { isPrivateThreadKind } from "@reintersect/zero/chatImport/privacy";
import { Array, HashMap, HashSet, Option, Order, pipe } from "effect";
import { canViewChannel, everyoneCannotView } from "#chatImport/discord/snapshot/visibility";

const CATEGORY_CHANNEL_TYPE = 4;

const GENERAL_CHANNEL_NAME = "general";

const KIND_BY_TYPE = HashMap.fromIterable<number, ChatImportChannelKind>([
  [0, "text"],
  [5, "announcement"],
  [15, "forum"],
  [16, "media"],
  [2, "voice"],
  [13, "stage"],
  [12, "privateThread"],
]);

export const discordChannelKind = (type: number) => HashMap.get(KIND_BY_TYPE, type);

export const THREAD_PARENT_KINDS = HashSet.fromIterable<ChatImportChannelKind>([
  "text",
  "announcement",
  "forum",
  "media",
]);

export const POST_KINDS = HashSet.fromIterable<ChatImportChannelKind>(["forum", "media"]);

const BY_POSITION = Order.mapInput(
  Order.number,
  ({ channel }: ImportedChannel) => channel.position,
);

export const importedChannels = (channels: ReadonlyArray<DiscordChannel>) =>
  Array.filterMap(channels, (channel) =>
    Option.map(
      Option.filter(discordChannelKind(channel.type), (kind) => !isPrivateThreadKind(kind)),
      (kind) => ({ channel, kind }) satisfies ImportedChannel,
    ),
  );

export const categoryNames = (channels: ReadonlyArray<DiscordChannel>) =>
  HashMap.fromIterable(
    Array.filterMap(channels, ({ id, type, name }) =>
      Option.map(
        Option.filter(name, () => type === CATEGORY_CHANNEL_TYPE),
        (category) => [id, category] as const,
      ),
    ),
  );

interface GeneralChannelOptions {
  readonly guild: Pick<DiscordGuild, "systemChannelId">;
  readonly channels: ReadonlyArray<ImportedChannel>;
}

export const generalChannelId = ({ guild, channels }: GeneralChannelOptions) =>
  pipe(
    guild.systemChannelId,
    Option.filter((id) => Array.some(channels, ({ channel }) => channel.id === id)),
    Option.orElse(() =>
      pipe(
        Array.filter(
          channels,
          ({ channel, kind }) =>
            kind === "text" &&
            Option.exists(channel.name, (name) => name.toLowerCase() === GENERAL_CHANNEL_NAME),
        ),
        Array.sort(BY_POSITION),
        Array.head,
        Option.map(({ channel }) => channel.id),
      ),
    ),
  );

interface ChannelAccessOptions {
  readonly guild: GuildPermissions;
  readonly channel: DiscordChannel;
  readonly viewers: Option.Option<ReadonlyArray<Viewer>>;
  readonly authors: ReadonlyArray<string>;
}

export const channelAccess = ({
  guild,
  channel,
  viewers,
  authors,
}: ChannelAccessOptions): DiscordChannelAccess => {
  const canView = (viewer: Viewer) =>
    canViewChannel({ guild, overwrites: channel.permissionOverwrites, viewer });
  const everyoneListedViews = Option.exists(
    viewers,
    (listed) => Array.isNonEmptyReadonlyArray(listed) && Array.every(listed, canView),
  );

  if (!everyoneCannotView(guild, channel.permissionOverwrites) || everyoneListedViews) {
    return {
      isPrivate: false,
      memberSourceIds: authors,
      membersUnknown: Array.isEmptyReadonlyArray(authors),
    };
  }

  return Option.match(viewers, {
    onNone: () => ({ isPrivate: true, memberSourceIds: [], membersUnknown: true }),
    onSome: (listed) => ({
      isPrivate: true,
      memberSourceIds: Array.filterMap(listed, (viewer) =>
        Option.liftPredicate(viewer.userId, () => canView(viewer)),
      ),
      membersUnknown: false,
    }),
  });
};

interface SnapshotChannelOptions {
  readonly imported: ImportedChannel;
  readonly categories: HashMap.HashMap<string, string>;
  readonly generalId: Option.Option<string>;
  readonly access: DiscordChannelAccess;
}

export const toSnapshotChannel = ({
  imported: { channel, kind },
  categories,
  generalId,
  access: { isPrivate, memberSourceIds, membersUnknown },
}: SnapshotChannelOptions) =>
  ({
    sourceChannelId: channel.id,
    name: Option.getOrElse(channel.name, () => channel.id),
    topic: Option.getOrElse(channel.topic, () => ""),
    purpose: "",
    memberCount: Array.isNonEmptyReadonlyArray(memberSourceIds) ? memberSourceIds.length : null,
    memberSourceIds,
    membersUnknown,
    isArchived: false,
    isPrivate,
    isGeneral: Option.contains(generalId, channel.id),
    createdAt: new Date(snowflakeToMs(channel.id)),
    kind,
    categoryName: Option.getOrNull(
      Option.flatMap(channel.parentId, (parentId) => HashMap.get(categories, parentId)),
    ),
    sourceParentId: Option.getOrNull(channel.parentId),
  }) satisfies SnapshotChannelRow;
