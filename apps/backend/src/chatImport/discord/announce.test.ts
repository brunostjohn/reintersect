import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { ChatImportStateError } from "@reintersect/effect/errors";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Effect, Exit, Layer, Option } from "effect";
import { vi } from "vitest";
import { CurrentPaid } from "#middleware/paid/definition";
import { announceDiscordImport, skipDiscordAnnouncement } from "./announce";
import { DiscordAnnounceChannelGoneError, DiscordAnnounceMissingAccessError } from "./errors";
import { discordJoinUrl } from "./joinLink";
import {
  DISCORD_TEST_API,
  discordAdmin,
  discordReply,
  memoryRedisLayer,
  pglitePrismaLayer,
  seedDiscordImport,
  stubDiscord,
} from "./testing";

vi.mock("@reintersect/copy/messages", () => ({
  m: { chat_import_discord_join_button: () => "Join on Reintersect" },
}));

const JOIN_TOKEN = "join-token-123";

const harness = (replies: Parameters<typeof stubDiscord>[0]) => {
  const discord = stubDiscord(replies);

  const layer = Layer.mergeAll(
    pglitePrismaLayer(),
    AnalyticsTestLayer,
    BackgroundJobsTestLayer,
    memoryRedisLayer(),
    discord.layer,
  );

  return {
    sent: discord.sent,
    run: <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      effect.pipe(Effect.provideService(CurrentPaid, discordAdmin), Effect.provide(layer)),
  };
};

const seedAnnounceStep = Effect.gen(function* () {
  const db = yield* PrismaService;

  const chatImport = yield* seedDiscordImport({
    wizardStep: "announce",
    sourceWorkspaceId: "G1",
    joinToken: JOIN_TOKEN,
  });
  const channel = yield* db.chatImportChannel.create({
    data: { importId: chatImport.id, sourceChannelId: "C1", name: "general", isGeneral: true },
  });

  return { chatImport, channel };
});

describe("announceDiscordImport", () => {
  it.effect("posts the admin's message with a join button and records the link to it", () => {
    const { sent, run } = harness([
      () => discordReply(200, { id: "M9", channel_id: "C1", content: "We moved" }),
    ]);

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { chatImport, channel } = yield* seedAnnounceStep;

      const result = yield* announceDiscordImport({
        importId: chatImport.id,
        channelId: channel.id,
        text: "  We moved to Reintersect  ",
      });

      expect(result).toStrictEqual({
        messageUrl: Option.some("https://discord.com/channels/G1/C1/M9"),
      });
      expect(sent.map(({ method, url }) => `${method} ${url}`)).toStrictEqual([
        `POST ${DISCORD_TEST_API}/channels/C1/messages`,
      ]);
      expect(JSON.parse(String(sent[0]?.body))).toStrictEqual({
        content: "We moved to Reintersect",
        components: [
          {
            type: 1,
            components: [
              { type: 2, style: 5, label: "Join on Reintersect", url: discordJoinUrl(JOIN_TOKEN) },
            ],
          },
        ],
      });
      expect(
        yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } }),
      ).toMatchObject({
        wizardStep: "extras",
        announcementPermalink: "https://discord.com/channels/G1/C1/M9",
        announcedAt: expect.any(Date),
      });
      expect(
        (yield* posthog.getCapturedEvents)
          .filter(({ event }) => event === "import_announced")
          .map(({ properties }) => properties),
      ).toMatchObject([{ import_id: chatImport.id, provider: "discord", channels: 1 }]);

      const again = yield* announceDiscordImport({
        importId: chatImport.id,
        channelId: channel.id,
        text: "Twice",
      });

      expect(again).toStrictEqual(result);
      expect(sent).toHaveLength(1);
    }).pipe(run);
  });

  it.effect("says the bot is missing access and lets the admin try again", () => {
    const { run } = harness([
      () => discordReply(403, { message: "Missing Permissions", code: 50_013 }),
    ]);

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { chatImport, channel } = yield* seedAnnounceStep;

      const exit = yield* Effect.exit(
        announceDiscordImport({ importId: chatImport.id, channelId: channel.id, text: "Hi" }),
      );

      expect(exit).toStrictEqual(Exit.fail(new DiscordAnnounceMissingAccessError()));
      expect(
        yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } }),
      ).toMatchObject({ announcedAt: null, wizardStep: "announce" });
    }).pipe(run);
  });

  it.effect("reports a channel Discord no longer has", () => {
    const { run } = harness([
      () => discordReply(404, { message: "Unknown Channel", code: 10_003 }),
    ]);

    return Effect.gen(function* () {
      const { chatImport, channel } = yield* seedAnnounceStep;

      const exit = yield* Effect.exit(
        announceDiscordImport({ importId: chatImport.id, channelId: channel.id, text: "Hi" }),
      );

      expect(exit).toStrictEqual(Exit.fail(new DiscordAnnounceChannelGoneError()));
    }).pipe(run);
  });

  it.effect("posts only in a text or announcement channel", () => {
    const { sent, run } = harness([]);

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { chatImport } = yield* seedAnnounceStep;
      const refused = yield* Effect.forEach(
        [
          { sourceChannelId: "C2", name: "voice", kind: "voice" as const },
          { sourceChannelId: "C3", name: "stage", kind: "stage" as const },
          { sourceChannelId: "C4", name: "help", kind: "forum" as const },
          {
            sourceChannelId: "C5",
            name: "offsite",
            kind: "privateThread" as const,
            isPrivate: true,
          },
        ],
        (data) => db.chatImportChannel.create({ data: { importId: chatImport.id, ...data } }),
      );

      const exits = yield* Effect.forEach(refused, ({ id }) =>
        Effect.exit(announceDiscordImport({ importId: chatImport.id, channelId: id, text: "Hi" })),
      );

      expect(exits).toStrictEqual(
        refused.map(() =>
          Exit.fail(new ChatImportStateError({ expected: "announcement channel" })),
        ),
      );
      expect(sent).toStrictEqual([]);
      expect(
        yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } }),
      ).toMatchObject({ announcedAt: null, wizardStep: "announce" });
    }).pipe(run);
  });

  it.effect("posts the join link in a private text channel the bot can see", () => {
    const { sent, run } = harness([
      () => discordReply(200, { id: "M8", channel_id: "C6", content: "We moved" }),
    ]);

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { chatImport } = yield* seedAnnounceStep;
      const leads = yield* db.chatImportChannel.create({
        data: { importId: chatImport.id, sourceChannelId: "C6", name: "leads", isPrivate: true },
      });

      const result = yield* announceDiscordImport({
        importId: chatImport.id,
        channelId: leads.id,
        text: "We moved",
      });

      expect(result.messageUrl).toStrictEqual(Option.some("https://discord.com/channels/G1/C6/M8"));
      expect(sent.map(({ url }) => url)).toStrictEqual([
        `${DISCORD_TEST_API}/channels/C6/messages`,
      ]);
    }).pipe(run);
  });

  it.effect("posts in a public announcement channel", () => {
    const { sent, run } = harness([
      () => discordReply(200, { id: "M9", channel_id: "C7", content: "We moved" }),
    ]);

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { chatImport } = yield* seedAnnounceStep;
      const news = yield* db.chatImportChannel.create({
        data: {
          importId: chatImport.id,
          sourceChannelId: "C7",
          name: "news",
          kind: "announcement",
        },
      });

      const result = yield* announceDiscordImport({
        importId: chatImport.id,
        channelId: news.id,
        text: "We moved",
      });

      expect(result.messageUrl).toStrictEqual(Option.some("https://discord.com/channels/G1/C7/M9"));
      expect(sent.map(({ url }) => url)).toStrictEqual([
        `${DISCORD_TEST_API}/channels/C7/messages`,
      ]);
    }).pipe(run);
  });
});

describe("skipDiscordAnnouncement", () => {
  it.effect("moves on to extras without posting anything", () => {
    const { sent, run } = harness([]);

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { chatImport } = yield* seedAnnounceStep;

      yield* skipDiscordAnnouncement(chatImport.id);

      expect(sent).toStrictEqual([]);
      expect(
        (yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } })).wizardStep,
      ).toBe("extras");
    }).pipe(run);
  });
});
