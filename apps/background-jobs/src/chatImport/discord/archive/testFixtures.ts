import type { DceExportContents } from "@reintersect/discord-export/testing";
import { msToSnowflake } from "@reintersect/discord-export";
import { dceExportFiles } from "@reintersect/discord-export/testing";
import { Array, Option } from "effect";

export const snowflakeAt = (iso: string, sequence = 0) =>
  (BigInt(msToSnowflake(Date.parse(iso))) + BigInt(sequence)).toString();

export const ARCHIVE_IDS = {
  guild: snowflakeAt("2023-01-01T00:00:00.000Z"),
  otherGuild: snowflakeAt("2023-01-01T00:00:00.000Z", 9),
  category: snowflakeAt("2023-02-01T00:00:00.000Z"),
  general: snowflakeAt("2024-01-01T00:00:00.000Z"),
  help: snowflakeAt("2024-02-01T00:00:00.000Z"),
  greeting: snowflakeAt("2026-09-10T10:00:00.000Z"),
  report: snowflakeAt("2026-09-11T09:00:00.000Z"),
  build: snowflakeAt("2026-09-11T10:00:00.000Z"),
  old: snowflakeAt("2026-07-01T10:00:00.000Z"),
  pinNotice: snowflakeAt("2026-09-10T11:00:00.000Z"),
  deployThread: snowflakeAt("2026-09-09T12:00:00.000Z"),
  deployReply: snowflakeAt("2026-09-09T13:00:00.000Z"),
  forumPost: snowflakeAt("2026-09-05T08:00:00.000Z"),
  forumReply: snowflakeAt("2026-09-06T08:00:00.000Z"),
  reportFile: snowflakeAt("2026-09-11T09:00:00.000Z", 1),
  logFile: snowflakeAt("2026-09-09T13:00:00.000Z", 1),
  emoji: snowflakeAt("2025-01-01T00:00:00.000Z"),
};

export const ARCHIVE_PEOPLE = {
  ada: {
    id: snowflakeAt("2022-01-01T00:00:00.000Z"),
    name: "ada",
    nickname: "Ada",
    avatarUrl: "Acme Guild_Files/ada-avatar.png",
  },
  grace: {
    id: snowflakeAt("2022-02-01T00:00:00.000Z"),
    name: "grace",
    nickname: "Grace",
    avatarUrl: "Acme Guild_Files/missing-avatar.png",
  },
  github: { id: snowflakeAt("2022-03-01T00:00:00.000Z"), name: "GitHub", isBot: true },
};

export const REPORT_PATH = "Acme Guild_Files/report-abc.pdf";

export const LOG_URL = "https://cdn.discordapp.com/attachments/1/2/log.txt";

const { ada, grace, github } = ARCHIVE_PEOPLE;

const ids = ARCHIVE_IDS;

const deployStarter = {
  channelId: ids.general,
  id: ids.deployThread,
  author: ada,
  content: "Deploy plan",
};

export const ARCHIVE_EXPORT: DceExportContents = {
  guild: { id: ids.guild, name: "Acme Guild", iconUrl: "Acme Guild_Files/icon-1234.png" },
  channels: [
    {
      id: ids.general,
      name: "general",
      categoryId: ids.category,
      category: "Text Channels",
      topic: "Company-wide chatter",
    },
    { id: ids.help, name: "help", type: "GuildForum" },
  ],
  threads: [
    { id: ids.deployThread, name: "Deploy plan", parentId: ids.general },
    { id: ids.forumPost, name: "How do I deploy?", parentId: ids.help },
  ],
  messages: [
    {
      channelId: ids.general,
      id: ids.greeting,
      author: ada,
      content: `Morning <@${grace.id}>`,
      fields: {
        mentions: [{ id: grace.id, name: grace.name, nickname: grace.nickname }],
        reactions: [
          {
            emoji: {
              id: ids.emoji,
              name: "partyparrot",
              code: "partyparrot",
              isAnimated: true,
              imageUrl: "Acme Guild_Files/partyparrot-1.gif",
            },
            count: 2,
          },
        ],
      },
    },
    {
      channelId: ids.general,
      id: ids.report,
      author: grace,
      content: "Weekly report attached",
      fields: {
        attachments: [
          { id: ids.reportFile, url: REPORT_PATH, fileName: "report.pdf", fileSizeBytes: 2048 },
        ],
      },
    },
    { channelId: ids.general, id: ids.build, author: github, content: "Build passed" },
    { channelId: ids.general, id: ids.old, author: ada, content: "Too old" },
    { channelId: ids.general, id: ids.pinNotice, author: ada, type: "ChannelPinnedMessage" },
    deployStarter,
    { ...deployStarter, channelId: ids.deployThread },
    {
      channelId: ids.deployThread,
      id: ids.deployReply,
      author: grace,
      content: "Looks good",
      fields: {
        attachments: [{ id: ids.logFile, url: LOG_URL, fileName: "log.txt", fileSizeBytes: 64 }],
      },
    },
    { channelId: ids.forumPost, id: ids.forumPost, author: ada, content: "How do I deploy?" },
    { channelId: ids.forumPost, id: ids.forumReply, author: grace, content: "Run the script" },
  ],
  extraEntries: [
    { name: "Acme Guild_Files/icon-1234.png", content: "icon" },
    { name: "Acme Guild_Files/ada-avatar.png", content: "avatar" },
    { name: "Acme Guild_Files/partyparrot-1.gif", content: "gif" },
    { name: REPORT_PATH, content: "report" },
  ],
};

export const exportEntry = (contents: DceExportContents, channelId: string) =>
  Option.getOrThrow(
    Array.findFirst(dceExportFiles(contents), ({ name }) => name.endsWith(`[${channelId}].json`)),
  );
