import type { DceExportContents } from "@reintersect/discord-export/testing";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { msToSnowflake } from "@reintersect/discord-export";
import { buildDceExportZip } from "@reintersect/discord-export/testing";
import { Effect } from "effect";

const OUTPUT_PATH = fileURLToPath(new URL("./discord-export-small.zip", import.meta.url));

const GUILD = { id: "1200000000000000001", name: "Fake Discord" };

const snowflake = (iso: string, sequence = 0) =>
  (BigInt(msToSnowflake(Date.parse(iso))) + BigInt(sequence)).toString();

const CREATED = "2025-01-15T10:00:00Z";

const ids = {
  textCategory: snowflake(CREATED, 1),
  general: snowflake(CREATED, 2),
  engineering: snowflake(CREATED, 3),
  communityCategory: snowflake(CREATED, 4),
  help: snowflake(CREATED, 5),
  question: snowflake("2026-09-02T08:30:00Z"),
  releaseThread: snowflake("2026-09-02T09:00:00Z"),
  loginPost: snowflake("2026-09-03T10:00:00Z"),
  darkModePost: snowflake("2026-09-04T11:00:00Z"),
  notes: snowflake("2026-09-01T09:30:00Z"),
};

const ada = {
  id: "1046811009574916126",
  name: "ada",
  nickname: "Ada Lovelace",
  roles: [{ id: "1046811009574916200", name: "Maintainers" }],
};

const grace = { id: "1046811009574916127", name: "grace", nickname: "Grace Hopper" };

const linus = { id: "1046811009574916128", name: "linus", nickname: "Linus Pauling" };

const weatherly = { id: "1046811009574916130", name: "Weatherly", isBot: true };

const TEXT_CHANNELS = { categoryId: ids.textCategory, category: "Text Channels" };

const RELEASE_NOTES = "Release notes\n\n- Faster sync\n- Dark mode in beta\n";

const RELEASE_NOTES_PATH = `${GUILD.name} - Text Channels - general [${ids.general}].json_Files/release-notes-5f2b9c1d.txt`;

const releasePlan = { id: ids.releaseThread, author: ada, content: "Release plan for v2" };

const contents: DceExportContents = {
  guild: GUILD,
  channels: [
    { id: ids.general, name: "general", topic: "Say hello", ...TEXT_CHANNELS },
    { id: ids.engineering, name: "engineering", ...TEXT_CHANNELS },
    {
      id: ids.help,
      name: "help",
      type: "GuildForum",
      categoryId: ids.communityCategory,
      category: "Community",
    },
  ],
  threads: [
    { id: ids.releaseThread, name: "Release plan", parentId: ids.engineering },
    { id: ids.loginPost, name: "Cannot log in", parentId: ids.help },
    { id: ids.darkModePost, name: "Dark mode please", parentId: ids.help },
  ],
  messages: [
    {
      channelId: ids.general,
      id: snowflake("2026-09-01T09:00:00Z"),
      author: ada,
      content: "Welcome to the new home",
    },
    {
      channelId: ids.general,
      id: snowflake("2026-09-01T09:15:00Z"),
      author: grace,
      content: "Glad to be here",
    },
    {
      channelId: ids.general,
      id: ids.notes,
      author: ada,
      content: "Release notes attached",
      fields: {
        attachments: [
          {
            id: snowflake("2026-09-01T09:30:00Z", 1),
            url: RELEASE_NOTES_PATH,
            fileName: "release-notes.txt",
            fileSizeBytes: Buffer.byteLength(RELEASE_NOTES),
          },
        ],
      },
    },
    {
      channelId: ids.general,
      id: snowflake("2026-09-01T10:00:00Z"),
      author: weatherly,
      content: "Forecast for launch day: 18°C and sunny",
    },
    {
      channelId: ids.engineering,
      id: ids.question,
      author: linus,
      content: "Should we cut the release today?",
    },
    {
      channelId: ids.engineering,
      id: snowflake("2026-09-02T08:45:00Z"),
      author: grace,
      type: "Reply",
      content: "Yes, after the smoke tests",
      fields: {
        reference: {
          type: "Default",
          messageId: ids.question,
          channelId: ids.engineering,
          guildId: GUILD.id,
        },
      },
    },
    { channelId: ids.engineering, ...releasePlan },
    { channelId: ids.releaseThread, ...releasePlan },
    {
      channelId: ids.releaseThread,
      id: snowflake("2026-09-02T09:30:00Z"),
      author: grace,
      content: "Cut it after the smoke tests",
    },
    {
      channelId: ids.releaseThread,
      id: snowflake("2026-09-02T10:00:00Z"),
      author: linus,
      content: "Smoke tests are green",
    },
    {
      channelId: ids.loginPost,
      id: ids.loginPost,
      author: grace,
      content: "I cannot log in since this morning",
    },
    {
      channelId: ids.loginPost,
      id: snowflake("2026-09-03T10:20:00Z"),
      author: ada,
      content: "Try clearing your cookies",
    },
    {
      channelId: ids.darkModePost,
      id: ids.darkModePost,
      author: linus,
      content: "Could we get a dark mode?",
    },
    {
      channelId: ids.darkModePost,
      id: snowflake("2026-09-04T11:20:00Z"),
      author: grace,
      content: "It is on the roadmap",
    },
  ],
  extraEntries: [{ name: RELEASE_NOTES_PATH, content: RELEASE_NOTES }],
};

await buildDceExportZip(contents).pipe(
  Effect.flatMap((bytes) => Effect.promise(() => writeFile(OUTPUT_PATH, bytes))),
  Effect.runPromise,
);
