import type { DceExportFile } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Exit, Option } from "effect";
import { DceExportDecodeError } from "#errors";
import generalExport from "#fixtures/dce-general.json";
import { classifyDiscordMessage } from "#message";
import { dceChannel } from "./channel.ts";
import { decodeDceExport } from "./decode.ts";
import { ensureRawMarkdown } from "./markdownRendered.ts";
import { dceToDiscordMessages } from "./messages.ts";

const ENTRY_NAME = "export/Rustaceans - Text Channels - general [869237470565392387].json";

const MEDIA_DIRECTORY =
  "export/Rustaceans - Text Channels - general [869237470565392387].json_Files";

const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

const decodeGeneral = decodeDceExport({ entryName: ENTRY_NAME, bytes: encode(generalExport) });

const exportWith = (overrides: Record<string, unknown>) => ({ ...generalExport, ...overrides });

describe("decodeDceExport", () => {
  it.effect("decodes a DiscordChatExporter JSON export message by message", () =>
    Effect.gen(function* () {
      const file = yield* decodeGeneral;

      expect(file.entryName).toBe(ENTRY_NAME);
      expect(file.guild.name).toBe("Rustaceans");
      expect(file.channel).toMatchObject({
        id: "869237470565392387",
        type: "GuildTextChat",
        categoryId: "869237470565392385",
      });
      expect(file.exportedAt).toBe("2026-10-03T11:00:00.123+01:00");
      expect(file.messages).toHaveLength(9);
      expect(file.invalidCount).toBe(1);
    }),
  );

  it.effect("fails with paths only when the JSON is not an export", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        decodeDceExport({ entryName: "notes.json", bytes: encode({ secret: "message text" }) }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new DceExportDecodeError({
            entryName: "notes.json",
            message: "Not a DiscordChatExporter JSON export (guild, channel, messages)",
          }),
        ),
      );
    }),
  );

  it.effect("fails without echoing text when the bytes are not JSON", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        decodeDceExport({
          entryName: "broken.json",
          bytes: new TextEncoder().encode("private words {"),
        }),
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(JSON.stringify(exit)).not.toContain("private words");
    }),
  );
});

describe("dceToDiscordMessages", () => {
  it.effect("maps DCE messages to the neutral Discord message", () =>
    Effect.gen(function* () {
      const messages = dceToDiscordMessages(yield* decodeGeneral);
      const [join, greeting, reply, files, command, forward, sticker, threadCreated, automod] =
        messages;

      expect(Array.map(messages, (message) => message.type)).toEqual([
        7, 0, 19, 0, 20, 0, 0, 18, 24,
      ]);
      expect(Array.map(messages, classifyDiscordMessage)).toEqual([
        "noise",
        "keep",
        "keep",
        "keep",
        "bot",
        "keep",
        "keep",
        "noise",
        "noise",
      ]);
      expect(join?.channelId).toBe("869237470565392387");
      expect(greeting).toMatchObject({
        content:
          "Hey <@1046811009574916127>, the RFC is in <#869237470565392388> <:ferris:1130000000000000001> **today** 🎉",
        author: {
          id: "1046811009574916126",
          username: "ada",
          displayName: "Ada Lovelace",
          isBot: false,
        },
        pinned: true,
        timestampMs: Date.parse("2026-09-28T09:15:42.175Z"),
        editedTimestampMs: Date.parse("2026-09-28T09:16:03.001Z"),
        reactions: [
          { name: "👍", emojiId: null, animated: false, count: 2 },
          { name: "ferris", emojiId: "1130000000000000001", animated: false, count: 1 },
        ],
        mentions: [{ id: "1046811009574916127", displayName: "Grace" }],
        mentionRoleIds: [],
        isWebhook: false,
      });
      expect(reply?.referencedMessageId).toBe(greeting?.id);
      expect(reply?.author.avatarUrl).toBe(`${MEDIA_DIRECTORY}/grace-9c7d1f0e2b3a4c5d.png`);
      expect(files?.attachments).toEqual([
        {
          id: "1554061354598400002",
          filename: "Test.txt",
          contentType: null,
          sizeBytes: 11,
          url: null,
          localPath: `${MEDIA_DIRECTORY}/Test-5f5c8b9c1a2b3c4d.txt`,
        },
        {
          id: "1554061354598400003",
          filename: "photo.png",
          contentType: null,
          sizeBytes: 204_800,
          url: "https://cdn.discordapp.com/attachments/869237470565392387/1554061354598400003/photo.png?ex=68e00000&is=68deae80&hm=0123abcd",
          localPath: null,
        },
      ]);
      expect(command).toMatchObject({
        author: { username: "Weatherly", isBot: true },
        embeds: [{ title: "Weather", description: "Sunny, **24C** in Dublin" }],
      });
      expect(forward).toMatchObject({
        referencedMessageId: "1400000000000000001",
        forwarded: [{ content: "Original **text**", attachments: [] }],
      });
      expect(sticker?.stickers).toEqual([{ id: "749054660769218631", name: "Wave" }]);
      expect(threadCreated?.content).toBe("Started a thread.");
      expect(automod?.poll).toBeNull();
    }),
  );

  it.effect("resolves media paths against the export file and drops absolute ones", () =>
    Effect.gen(function* () {
      const file: DceExportFile = {
        ...(yield* decodeGeneral),
        entryName: "server/out/general.json",
      };
      const withPaths = (url: string) =>
        Option.getOrThrow(
          Array.head(
            dceToDiscordMessages({
              ...file,
              messages: [
                {
                  ...file.messages[1],
                  attachments: [{ id: "1", url, fileName: "a.png", fileSizeBytes: 1 }],
                },
              ],
            }),
          ),
        ).attachments[0];

      expect(withPaths("media\\a.png")).toMatchObject({ localPath: "server/out/media/a.png" });
      expect(withPaths(".\\media\\..\\a.png")).toMatchObject({ localPath: "server/out/a.png" });
      expect(withPaths("C:\\Users\\ada\\media\\a.png")).toMatchObject({
        url: null,
        localPath: null,
      });
      expect(withPaths("/home/ada/media/a.png")).toMatchObject({ url: null, localPath: null });
    }),
  );
});

describe("ensureRawMarkdown", () => {
  it.effect("accepts an export with raw Discord markdown", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(ensureRawMarkdown(yield* decodeGeneral));

      expect(Exit.isSuccess(exit)).toBe(true);
    }),
  );

  it.effect.each([
    {
      name: "custom emoji",
      fields: { content: "nice :ferris:", inlineEmojis: generalExport.messages[1]?.inlineEmojis },
    },
    {
      name: "user mentions",
      fields: { content: "hey @Grace", mentions: generalExport.messages[1]?.mentions },
    },
  ])("rejects an export whose $name were already rendered", ({ fields }) =>
    Effect.gen(function* () {
      const rendered = { ...generalExport.messages[1], ...fields };
      const file = yield* decodeDceExport({
        entryName: ENTRY_NAME,
        bytes: encode(exportWith({ messages: [rendered] })),
      });

      const exit = yield* Effect.exit(ensureRawMarkdown(file));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(JSON.stringify(exit)).toContain("DceMarkdownRenderedError");
    }),
  );

  it.effect("does not treat a reply ping as a rendered mention", () =>
    Effect.gen(function* () {
      const reply = {
        ...generalExport.messages[2],
        content: "on it",
        mentions: generalExport.messages[1]?.mentions,
      };
      const file = yield* decodeDceExport({
        entryName: ENTRY_NAME,
        bytes: encode(exportWith({ messages: [reply] })),
      });

      const exit = yield* Effect.exit(ensureRawMarkdown(file));

      expect(Exit.isSuccess(exit)).toBe(true);
    }),
  );
});

describe("dceChannel", () => {
  const header = (channel: Record<string, unknown>) =>
    decodeDceExport({
      entryName: ENTRY_NAME,
      bytes: encode(exportWith({ channel: { ...generalExport.channel, ...channel } })),
    });

  it.effect("maps a text channel with its category", () =>
    Effect.gen(function* () {
      const info = Option.getOrThrow(dceChannel(yield* decodeGeneral));

      expect(info.thread).toBeNull();
      expect(info.snapshot).toEqual({
        sourceChannelId: "869237470565392387",
        name: "general",
        topic: "Say hi",
        purpose: "",
        memberCount: null,
        memberSourceIds: [],
        isArchived: false,
        isPrivate: false,
        isGeneral: false,
        createdAt: new Date("2021-07-26T15:19:22.634Z"),
        kind: "text",
        categoryName: "Text Channels",
        sourceParentId: "869237470565392385",
      });
    }),
  );

  it.effect.each([
    ["GuildNews", "announcement"],
    ["GuildVoiceChat", "voice"],
    ["GuildStageVoice", "stage"],
    ["GuildForum", "forum"],
  ])("maps %s to %s", ([type, kind]) =>
    Effect.gen(function* () {
      const info = Option.getOrThrow(dceChannel(yield* header({ type })));

      expect(info.snapshot.kind).toBe(kind);
    }),
  );

  it.effect.each([
    ["GuildPublicThread", "forum", false],
    ["GuildPrivateThread", "text", true],
    ["GuildNewsThread", "announcement", false],
  ] as const)("maps a %s file to its parent and the thread", ([type, parentKind, isPrivate]) =>
    Effect.gen(function* () {
      const info = Option.getOrThrow(
        dceChannel(
          yield* header({
            id: "1554066387763200005",
            type,
            categoryId: "869237470565392389",
            category: "help",
            name: "Cannot log in",
          }),
        ),
      );

      expect(info.snapshot).toMatchObject({
        sourceChannelId: "869237470565392389",
        name: "help",
        kind: parentKind,
        categoryName: null,
        sourceParentId: null,
      });
      expect(info.thread).toEqual({
        id: "1554066387763200005",
        name: "Cannot log in",
        parentId: "869237470565392389",
        isPrivate,
      });
    }),
  );

  it.effect.each(["GuildCategory", "DirectTextChat", "DirectGroupTextChat", "GuildDirectory"])(
    "skips a %s file",
    (type) =>
      Effect.gen(function* () {
        expect(Option.isNone(dceChannel(yield* header({ type })))).toBe(true);
      }),
  );
});
