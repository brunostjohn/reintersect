import type { ZipFixtureEntry } from "@reintersect/chat-import/testing";
import type { DceExportContents } from "#testing/types";
import { FileSystem } from "@effect/platform";
import { NodeFileSystem } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { openZipArchive } from "@reintersect/chat-import/zip";
import { Array, Effect, Exit, Option } from "effect";
import { prepareDiscordMessages } from "#drafts";
import { DceExportMissingError } from "#errors";
import { buildDceExportZip, dceExportFiles } from "#testing/buildDceExportZip";
import { readDceArchive } from "./archive.ts";
import { readDceChannel } from "./channelMessages.ts";
import { looseFilesArchive } from "./looseFiles.ts";

const MAX_ENTRY_BYTES = 1_000_000;

const ids = {
  textCategory: "1000000000000000100",
  general: "1000000000000000101",
  announcements: "1000000000000000102",
  help: "1000000000000000103",
  releaseThread: "1000000000000000210",
  privateThread: "1000000000000000220",
  forumPost: "1000000000000000230",
};

const ada = {
  id: "1046811009574916126",
  name: "ada",
  nickname: "Ada Lovelace",
  roles: [{ id: "869237470565392390", name: "Maintainers" }],
};

const grace = { id: "1046811009574916127", name: "grace" };

const weatherly = { id: "1046811009574916128", name: "Weatherly", isBot: true };

const party = {
  id: "1130000000000000002",
  name: "party",
  code: "party",
  isAnimated: true,
  imageUrl: "https://cdn.discordapp.com/emojis/1130000000000000002.gif?size=96",
};

const server: DceExportContents = {
  guild: { id: "869237470565392384", name: "Rustaceans" },
  channels: [
    { id: ids.general, name: "general", categoryId: ids.textCategory, category: "Text Channels" },
    {
      id: ids.announcements,
      name: "announcements",
      type: "GuildNews",
      categoryId: ids.textCategory,
      category: "Text Channels",
    },
    { id: ids.help, name: "help", type: "GuildForum" },
  ],
  threads: [
    { id: ids.releaseThread, name: "Release plan", parentId: ids.general },
    {
      id: ids.privateThread,
      name: "Hiring",
      parentId: ids.general,
      type: "GuildPrivateThread",
    },
    { id: ids.forumPost, name: "Cannot log in", parentId: ids.help },
  ],
  messages: [
    { channelId: ids.general, id: "1000000000000000201", author: ada, content: "hello" },
    { channelId: ids.general, id: ids.releaseThread, author: ada, content: "Shall we ship?" },
    { channelId: ids.general, id: "1000000000000000212", author: grace, content: "after" },
    { channelId: ids.releaseThread, id: ids.releaseThread, author: ada, content: "Shall we ship?" },
    { channelId: ids.releaseThread, id: "1000000000000000215", author: grace, content: "yes" },
    { channelId: ids.privateThread, id: "1000000000000000221", author: weatherly, content: "Bot" },
    { channelId: ids.privateThread, id: "1000000000000000222", author: grace, content: "hi" },
    { channelId: ids.forumPost, id: ids.forumPost, author: ada, content: "Cannot log in" },
    { channelId: ids.forumPost, id: "1000000000000000231", author: grace, content: "Try again" },
    {
      channelId: ids.announcements,
      id: "1000000000000000301",
      author: ada,
      content: "v1 is out <a:party:1130000000000000002>",
      fields: {
        reactions: [{ emoji: party, count: 3, users: [] }],
        inlineEmojis: [party],
      },
    },
  ],
};

const directMessages = dceExportFiles({
  guild: { id: "0", name: "Direct Messages" },
  channels: [{ id: "1000000000000000900", name: "ada", type: "DirectTextChat" }],
  messages: [{ channelId: "1000000000000000900", id: "1000000000000000901", author: ada }],
});

const otherServer = dceExportFiles({
  guild: { id: "869237470565399999", name: "Elsewhere" },
  channels: [{ id: "1000000000000000800", name: "lobby" }],
  messages: [],
});

const generalEntry = "Rustaceans - Text Channels - general [1000000000000000101].json";

const noise: ReadonlyArray<ZipFixtureEntry> = [
  { name: `${generalEntry}_Files/photo-0123456789abcdef.png`, content: "png" },
  { name: `${generalEntry}_Files/sticker-0123456789abcdef.json`, content: "{}" },
  { name: "__MACOSX/._notes.json", content: "{}" },
  { name: "notes.json", content: JSON.stringify({ hello: "world" }) },
];

const looseArchive = (entries: ReadonlyArray<ZipFixtureEntry>) =>
  looseFilesArchive(
    Array.map(entries, (entry) => {
      const bytes = new TextEncoder().encode(entry.content);

      return { name: entry.name, sizeBytes: bytes.byteLength, read: Effect.succeed(bytes) };
    }),
  );

const serverArchive = looseArchive([
  ...dceExportFiles(server),
  ...directMessages,
  ...otherServer,
  ...noise,
]);

const messageIds = (messages: ReadonlyArray<{ readonly id: string }>) =>
  Array.map(messages, (message) => message.id);

describe("readDceArchive", () => {
  it.effect("reads the server, its channels, threads, people, roles, and emoji", () =>
    Effect.gen(function* () {
      const archive = yield* readDceArchive({
        archive: serverArchive,
        maxEntryBytes: MAX_ENTRY_BYTES,
      });

      expect(archive.guild).toEqual({
        id: "869237470565392384",
        name: "Rustaceans",
        iconUrl: null,
      });
      expect(
        Array.map(archive.channels, ({ snapshot }) => [
          snapshot.sourceChannelId,
          snapshot.name,
          snapshot.kind,
          snapshot.isGeneral,
          snapshot.categoryName,
          snapshot.sourceParentId,
          snapshot.memberSourceIds,
        ]),
      ).toEqual([
        [
          ids.general,
          "general",
          "text",
          true,
          "Text Channels",
          ids.textCategory,
          [ada.id, grace.id],
        ],
        [
          ids.announcements,
          "announcements",
          "announcement",
          false,
          "Text Channels",
          ids.textCategory,
          [ada.id],
        ],
        [ids.help, "help", "forum", false, null, null, [ada.id, grace.id]],
      ]);
      expect(Array.map(archive.channels, (channel) => channel.entryNames)).toEqual([
        [generalEntry],
        ["Rustaceans - Text Channels - announcements [1000000000000000102].json"],
        [],
      ]);
      expect(
        Array.map(archive.channels, (channel) =>
          Array.map(channel.threads, (thread) => [thread.id, thread.name, thread.isPrivate]),
        ),
      ).toEqual([
        [
          [ids.releaseThread, "Release plan", false],
          [ids.privateThread, "Hiring", true],
        ],
        [],
        [[ids.forumPost, "Cannot log in", false]],
      ]);
      expect(
        Array.map(archive.channels[0]?.threads ?? [], (thread) => [
          thread.id,
          thread.humanAuthorIds,
        ]),
      ).toEqual([
        [ids.releaseThread, [ada.id, grace.id]],
        [ids.privateThread, [grace.id]],
      ]);
      expect(
        Array.map(archive.people, (person) => [
          person.sourceUserId,
          person.displayName,
          person.username,
          person.isBot,
        ]),
      ).toEqual([
        [ada.id, "Ada Lovelace", "ada", false],
        [grace.id, "grace", "grace", false],
        [weatherly.id, "Weatherly", "Weatherly", true],
      ]);
      expect(archive.roles).toEqual([{ id: "869237470565392390", name: "Maintainers" }]);
      expect(archive.customEmoji).toEqual([
        { id: party.id, name: "party", animated: true, imageUrl: party.imageUrl },
      ]);
      expect(archive.messageCount).toBe(10);
      expect(archive.invalidCount).toBe(0);
      expect(archive.skippedEntries).toEqual([
        { entryName: "Direct Messages - ada [1000000000000000900].json", reason: "directMessages" },
        { entryName: "Elsewhere - lobby [1000000000000000800].json", reason: "otherServer" },
        { entryName: "notes.json", reason: "notAnExport" },
      ]);
    }),
  );

  it.effect("fails when the archive holds no DiscordChatExporter export", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        readDceArchive({
          archive: looseArchive([...noise, ...directMessages]),
          maxEntryBytes: MAX_ENTRY_BYTES,
        }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new DceExportMissingError({ message: "No DiscordChatExporter server export found" }),
        ),
      );
    }),
  );

  it.effect("fails when the export already rendered its markdown", () =>
    Effect.gen(function* () {
      const rendered = dceExportFiles({
        ...server,
        threads: [],
        messages: [
          {
            channelId: ids.general,
            id: "1000000000000000201",
            author: ada,
            content: "v1 is out :party:",
            fields: { inlineEmojis: [party] },
          },
        ],
      });

      const exit = yield* Effect.exit(
        readDceArchive({ archive: looseArchive(rendered), maxEntryBytes: MAX_ENTRY_BYTES }),
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(JSON.stringify(exit)).toContain(generalEntry);
    }),
  );

  it.scoped("reads a zipped export", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;

      const directory = yield* fs.makeTempDirectoryScoped();
      const path = `${directory}/discord.zip`;

      yield* fs.writeFile(path, yield* buildDceExportZip({ ...server, root: "out/" }));

      const archive = yield* readDceArchive({
        archive: yield* openZipArchive(path),
        maxEntryBytes: MAX_ENTRY_BYTES,
      });

      expect(Array.map(archive.channels, (channel) => channel.snapshot.name)).toEqual([
        "general",
        "announcements",
        "help",
      ]);
      expect(archive.channels[0]?.entryNames).toEqual([`out/${generalEntry}`]);
    }).pipe(Effect.provide(NodeFileSystem.layer)),
  );
});

describe("readDceChannel", () => {
  const channelNamed = (name: string) =>
    Effect.map(
      readDceArchive({ archive: serverArchive, maxEntryBytes: MAX_ENTRY_BYTES }),
      (archive) =>
        Option.getOrThrow(
          Array.findFirst(archive.channels, (channel) => channel.snapshot.name === name),
        ),
    );

  it.effect("moves a thread starter out of its parent channel and into the thread", () =>
    Effect.gen(function* () {
      const general = yield* channelNamed("general");

      const read = yield* readDceChannel({
        archive: serverArchive,
        channel: general,
        maxEntryBytes: MAX_ENTRY_BYTES,
      });

      expect(messageIds(read.messages)).toEqual(["1000000000000000201", "1000000000000000212"]);
      expect(
        Array.map(read.threads, ({ thread, messages }) => [thread, messageIds(messages)]),
      ).toEqual([
        [
          { id: ids.releaseThread, name: "Release plan", starterMessageId: ids.releaseThread },
          [ids.releaseThread, "1000000000000000215"],
        ],
        [
          { id: ids.privateThread, name: "Hiring", starterMessageId: "1000000000000000222" },
          ["1000000000000000221", "1000000000000000222"],
        ],
      ]);
    }),
  );

  it.effect("takes the starter from the parent when the thread file lacks it", () =>
    Effect.gen(function* () {
      const files = dceExportFiles({
        ...server,
        messages: Array.filter(
          server.messages,
          (message) =>
            !(message.channelId === ids.releaseThread && message.id === ids.releaseThread),
        ),
      });
      const archive = looseArchive(files);
      const general = Option.getOrThrow(
        Array.findFirst(
          (yield* readDceArchive({ archive, maxEntryBytes: MAX_ENTRY_BYTES })).channels,
          (channel) => channel.snapshot.name === "general",
        ),
      );

      const read = yield* readDceChannel({
        archive,
        channel: general,
        maxEntryBytes: MAX_ENTRY_BYTES,
      });

      expect(messageIds(read.messages)).toEqual(["1000000000000000201", "1000000000000000212"]);
      expect(Array.map(read.threads[0]?.messages ?? [], (message) => message.content)).toEqual([
        "Shall we ship?",
        "yes",
      ]);
    }),
  );

  it.effect("merges partitions of one channel without duplicates", () =>
    Effect.gen(function* () {
      const partTwo = Array.map(
        dceExportFiles({
          ...server,
          channels: [server.channels[0] ?? { id: ids.general, name: "general" }],
          threads: [],
          messages: [
            { channelId: ids.general, id: "1000000000000000212", author: grace, content: "after" },
            { channelId: ids.general, id: "1000000000000000213", author: grace, content: "later" },
          ],
        }),
        (entry) => ({ ...entry, name: entry.name.replace(".json", " [part 2].json") }),
      );
      const archive = looseArchive([...dceExportFiles(server), ...partTwo]);
      const general = Option.getOrThrow(
        Array.findFirst(
          (yield* readDceArchive({ archive, maxEntryBytes: MAX_ENTRY_BYTES })).channels,
          (channel) => channel.snapshot.name === "general",
        ),
      );

      const read = yield* readDceChannel({
        archive,
        channel: general,
        maxEntryBytes: MAX_ENTRY_BYTES,
      });

      expect(general.entryNames).toHaveLength(2);
      expect(messageIds(read.messages)).toEqual([
        "1000000000000000201",
        "1000000000000000212",
        "1000000000000000213",
      ]);
    }),
  );

  it.effect("drafts a forum post as a titled thread of its forum", () =>
    Effect.gen(function* () {
      const help = yield* channelNamed("help");
      const read = yield* readDceChannel({
        archive: serverArchive,
        channel: help,
        maxEntryBytes: MAX_ENTRY_BYTES,
      });
      const post = Option.getOrThrow(Array.head(read.threads));

      const prepared = yield* prepareDiscordMessages({
        importId: "imp_1",
        channel: { sourceChannelId: help.snapshot.sourceChannelId, name: help.snapshot.name },
        thread: post.thread,
        messages: post.messages,
        context: { people: new Map(), channels: new Map(), roles: new Map() },
        window: null,
        keepBots: false,
        maxFileBytes: MAX_ENTRY_BYTES,
      });

      expect(read.messages).toEqual([]);
      expect(
        Array.map(prepared.drafts, (draft) => [
          draft.kind,
          draft.sourceChannelId,
          draft.sourceThreadId,
          draft.threadTitle,
          draft.plainText,
        ]),
      ).toEqual([
        ["threadParent", ids.help, ids.forumPost, "Cannot log in", "Cannot log in"],
        ["threadReply", ids.help, ids.forumPost, null, "Try again"],
      ]);
    }),
  );
});
