import type { DiscordMessage } from "@reintersect/discord-export";
import { describe, expect, it } from "@effect/vitest";
import { FOLD_BOT_REPLY_CAP } from "@reintersect/chat-import/fold";
import { PrismaService } from "@reintersect/database";
import { buildDiscordMessage } from "@reintersect/discord-export/testing";
import { BRUNO_TEAM_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { keepCrawledFoldBotTimeline, keepUnitsFoldBotTimeline } from "#chatImport/discord/foldBots";

const IMPORT_ID = "discord-fold-bots";
const CHANNEL = "1200000000000000001";
const BASE_MS = Date.parse("2026-09-01T12:00:00Z");

interface BotOptions {
  readonly id: string;
  readonly name: string;
  readonly content?: string;
  readonly embed?: string;
  readonly minute: number;
}

const bot = ({ id, name, content = "", embed, minute }: BotOptions): DiscordMessage =>
  buildDiscordMessage({
    id,
    content,
    timestampMs: BASE_MS + minute * 60_000,
    author: { id: `bot-${name}`, username: name, displayName: name, avatarUrl: null, isBot: true },
    embeds: embed === undefined ? [] : [{ title: embed, description: null }],
  });

const human = (id: string, minute: number) =>
  buildDiscordMessage({ id, content: `note ${id}`, timestampMs: BASE_MS + minute * 60_000 });

const ids = (messages: ReadonlyArray<DiscordMessage>) => Array.map(messages, ({ id }) => id);

describe("keepUnitsFoldBotTimeline", () => {
  it("keeps people and timeline bots and drops chatty bots", () => {
    const [unit] = keepUnitsFoldBotTimeline([
      {
        messages: [
          human("h1", 0),
          bot({ id: "b1", name: "GitHub", embed: "main deployed to production", minute: 1 }),
          bot({ id: "b2", name: "Giphy", content: "a cat", minute: 2 }),
          bot({ id: "b3", name: "Helper", content: "Incident resolved", minute: 3 }),
          bot({ id: "b4", name: "Helper", content: "good morning", minute: 4 }),
        ],
      },
    ]);

    expect(ids(unit?.messages ?? [])).toEqual(["h1", "b1", "b3"]);
  });

  it("filters a channel and its threads as one timeline", () => {
    const units = keepUnitsFoldBotTimeline([
      { thread: null, messages: [bot({ id: "b1", name: "GitHub", content: "Push", minute: 1 })] },
      {
        thread: "T1",
        messages: [bot({ id: "b2", name: "Giphy", content: "a cat", minute: 2 }), human("h1", 3)],
      },
    ]);

    expect(Array.map(units, ({ thread, messages }) => [thread, ids(messages)])).toEqual([
      [null, ["b1"]],
      ["T1", ["h1"]],
    ]);
  });
});

const seedKeptBots = (count: number) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.chatImport.create({
      data: {
        id: IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        provider: "discord",
        source: "oauth",
      },
    });
    yield* db.chatImportPerson.create({
      data: {
        id: "fold-bot",
        importId: IMPORT_ID,
        sourceUserId: "bot-GitHub",
        displayName: "GitHub",
        isBot: true,
      },
    });
    yield* db.chatArchiveMessage.createMany({
      data: Array.makeBy(count, (index) => ({
        id: `kept_${index}`,
        organizationId: REINTERSECT_ORG_ID,
        importId: IMPORT_ID,
        teamId: BRUNO_TEAM_ID,
        sourceChannelId: CHANNEL,
        provider: "discord" as const,
        sourceChannelName: "deploys",
        sourceMessageId: `14000000000000${String(index).padStart(5, "0")}`,
        kind: "message" as const,
        authorId: "fold-bot",
        plainText: "main deployed",
        createdAt: new Date(BASE_MS - (index + 1) * 60_000),
      })),
    });
  });

describe("keepCrawledFoldBotTimeline", () => {
  it.effect("spends what is left of the channel's cap on state changes first", () =>
    Effect.gen(function* () {
      yield* seedKeptBots(FOLD_BOT_REPLY_CAP - 1);

      const kept = yield* keepCrawledFoldBotTimeline({
        importId: IMPORT_ID,
        sourceChannelId: CHANNEL,
        messages: [
          bot({ id: "b1", name: "GitHub", content: "Build started", minute: 1 }),
          bot({ id: "b2", name: "GitHub", content: "main deployed", minute: 2 }),
          human("h1", 3),
        ],
      });

      expect(ids(kept)).toEqual(["b2", "h1"]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
