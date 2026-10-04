import type {
  DceExportContents,
  DceFixtureAuthor,
  DceFixtureChannel,
  DceFixtureChannelHeader,
  DceFixtureMessage,
} from "./types.ts";
import { buildZip } from "@reintersect/chat-import/testing";
import { Array, Effect, Option } from "effect";
import { snowflakeToMs } from "#snowflake";

const EXPORTED_AT = "2026-10-03T11:00:00.000+00:00";

const DEFAULT_AVATAR_URL = "https://cdn.discordapp.com/embed/avatars/0.png";

const UNSAFE_FILE_NAME_CHARACTERS = /[\\/:*?"<>|]/g;

const isoWithOffset = (ms: number) => new Date(ms).toISOString().replace("Z", "+00:00");

const dceAuthor = (author: DceFixtureAuthor) => ({
  id: author.id,
  name: author.name,
  discriminator: "0000",
  nickname: author.nickname ?? author.name,
  color: null,
  isBot: author.isBot ?? false,
  roles: Array.map(author.roles ?? [], (role, index) => ({
    id: role.id,
    name: role.name,
    color: null,
    position: index + 1,
  })),
  avatarUrl: author.avatarUrl ?? DEFAULT_AVATAR_URL,
});

const dceMessage = ({ id, author, content, type, timestamp, fields }: DceFixtureMessage) => ({
  id,
  type: type ?? "Default",
  timestamp: timestamp ?? isoWithOffset(snowflakeToMs(id)),
  timestampEdited: null,
  callEndedTimestamp: null,
  isPinned: false,
  content: content ?? "",
  author: dceAuthor(author),
  attachments: [],
  embeds: [],
  stickers: [],
  reactions: [],
  mentions: [],
  inlineEmojis: [],
  ...fields,
});

const exportEntry = (contents: DceExportContents, channel: DceFixtureChannelHeader) => {
  const messages = Array.map(
    Array.filter(contents.messages, (message) => message.channelId === channel.id),
    dceMessage,
  );
  const parent = channel.category === null ? "" : ` - ${channel.category}`;
  const baseName = `${contents.guild.name}${parent} - ${channel.name} [${channel.id}]`;

  return {
    name: `${contents.root ?? ""}${baseName.replace(UNSAFE_FILE_NAME_CHARACTERS, "_")}.json`,
    content: JSON.stringify(
      {
        guild: {
          id: contents.guild.id,
          name: contents.guild.name,
          iconUrl: contents.guild.iconUrl ?? null,
        },
        channel,
        dateRange: { after: null, before: null },
        exportedAt: EXPORTED_AT,
        messages,
        messageCount: messages.length,
      },
      null,
      2,
    ),
  };
};

const channelHeader = (channel: DceFixtureChannel): DceFixtureChannelHeader => ({
  id: channel.id,
  type: channel.type ?? "GuildTextChat",
  categoryId: channel.categoryId ?? null,
  category: channel.category ?? null,
  name: channel.name,
  topic: channel.topic ?? null,
});

export const dceExportFiles = (contents: DceExportContents) => [
  ...Array.map(
    Array.filter(contents.channels, (channel) => channel.type !== "GuildForum"),
    (channel) => exportEntry(contents, channelHeader(channel)),
  ),
  ...Array.map(contents.threads ?? [], (thread) =>
    exportEntry(contents, {
      id: thread.id,
      type: thread.type ?? "GuildPublicThread",
      categoryId: thread.parentId,
      category: Option.getOrNull(
        Option.map(
          Array.findFirst(contents.channels, (channel) => channel.id === thread.parentId),
          (channel) => channel.name,
        ),
      ),
      name: thread.name,
      topic: null,
    }),
  ),
  ...(contents.extraEntries ?? []),
];

export const buildDceExportZip = Effect.fn("discordExport.buildDceExportZip")(
  (contents: DceExportContents) => buildZip({ entries: dceExportFiles(contents) }),
);
