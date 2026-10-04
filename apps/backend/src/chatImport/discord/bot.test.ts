import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { Array, Effect, Layer } from "effect";
import { cancelChatImport, confirmChatImportOptions, dismissChatImport } from "#chatImport/options";
import { CurrentPaid } from "#middleware/paid/definition";
import { leaveUnusedDiscordServer } from "./bot";
import {
  DISCORD_TEST_API,
  discordAdmin,
  pglitePrismaLayer,
  seedDiscordImport,
  stubDiscord,
} from "./testing";

const testLayer = () =>
  Layer.mergeAll(
    pglitePrismaLayer(),
    AnalyticsTestLayer,
    BackgroundJobsTestLayer,
    Layer.succeed(S3Service, {
      deleteAgentAttachment: () => Effect.void,
    } as unknown as S3Service),
  );

const asAdmin = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provideService(CurrentPaid, discordAdmin), Effect.provide(testLayer()));

const scheduledJobIds = Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs).pipe(
  Effect.map(Array.map(({ jobId }) => jobId)),
);

describe("confirmChatImportOptions for a Discord bot import", () => {
  it.effect("drops the Slack-only extras and starts the emoji, avatars and history tracks", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const chatImport = yield* seedDiscordImport({
        wizardStep: "extras",
        sourceWorkspaceId: "G1",
      });

      yield* confirmChatImportOptions({
        importId: chatImport.id,
        windowDays: 30,
        includeBookmarks: true,
        includePins: true,
        includeEmoji: true,
        includeMemory: true,
      });

      expect(
        yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } }),
      ).toMatchObject({
        windowDays: 30,
        includeBookmarks: false,
        includePins: false,
        includeEmoji: true,
        wizardStep: "export",
        extrasStatus: "queued",
      });
      expect(yield* jobs.getScheduledJobs).toMatchObject([
        { jobId: "chat-import-extras", payload: { importId: chatImport.id } },
        { jobId: "chat-import-avatars", payload: { importId: chatImport.id } },
        {
          jobId: "chat-import-discord-history",
          payload: { importId: chatImport.id },
          options: { attempts: 3, backoff: { type: "exponential", delay: 5000, jitter: 0.2 } },
        },
      ]);
    }).pipe(asAdmin),
  );

  it.effect("skips extras when emoji are off and still starts the history right away", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* seedDiscordImport({
        wizardStep: "extras",
        sourceWorkspaceId: "G1",
      });

      yield* confirmChatImportOptions({
        importId: chatImport.id,
        windowDays: 90,
        includeBookmarks: false,
        includePins: false,
        includeEmoji: false,
        includeMemory: false,
      });

      expect(
        (yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } })).extrasStatus,
      ).toBe("skipped");
      expect(yield* scheduledJobIds).toStrictEqual([
        "chat-import-avatars",
        "chat-import-discord-history",
      ]);
    }).pipe(asAdmin),
  );

  it.effect(
    "imports emoji and avatars for an archive import and leaves history to the export",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const chatImport = yield* seedDiscordImport({ source: "export", wizardStep: "extras" });

        yield* confirmChatImportOptions({
          importId: chatImport.id,
          windowDays: 90,
          includeBookmarks: false,
          includePins: false,
          includeEmoji: true,
          includeMemory: true,
        });

        expect(
          (yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } })).extrasStatus,
        ).toBe("queued");
        expect(yield* scheduledJobIds).toStrictEqual(["chat-import-extras", "chat-import-avatars"]);
      }).pipe(asAdmin),
  );
});

describe("cancel and dismiss for a Discord bot import", () => {
  it.effect("asks the bot to leave the server when the import is cancelled", () =>
    Effect.gen(function* () {
      const chatImport = yield* seedDiscordImport({ sourceWorkspaceId: "G1" });

      yield* cancelChatImport(chatImport.id);

      expect(yield* scheduledJobIds).toStrictEqual([
        "chat-import-finalize",
        "chat-import-discord-leave",
      ]);
    }).pipe(asAdmin),
  );

  it.effect("asks the bot to leave when a failed import is dismissed", () =>
    Effect.gen(function* () {
      const chatImport = yield* seedDiscordImport({
        status: "failed",
        failureCode: "internal",
        sourceWorkspaceId: "G1",
      });

      yield* dismissChatImport(chatImport.id);

      expect(yield* scheduledJobIds).toStrictEqual([
        "chat-import-finalize",
        "chat-import-discord-leave",
      ]);
    }).pipe(asAdmin),
  );

  it.effect("does not ask again once the bot has already left", () =>
    Effect.gen(function* () {
      const chatImport = yield* seedDiscordImport({
        sourceWorkspaceId: "G1",
        botLeftAt: new Date("2026-10-01T00:00:00.000Z"),
      });

      yield* cancelChatImport(chatImport.id);

      expect(yield* scheduledJobIds).toStrictEqual(["chat-import-finalize"]);
    }).pipe(asAdmin),
  );
});

describe("leaveUnusedDiscordServer", () => {
  const leaveFrom = (status: "active" | "failed" | "completed" | "cancelled", botLeftAt?: Date) => {
    const discord = stubDiscord([() => new Response(null, { status: 204 })]);

    return Effect.gen(function* () {
      yield* seedDiscordImport({
        status,
        activeOrganizationId: null,
        sourceWorkspaceId: "G1",
        botLeftAt,
      });
      yield* leaveUnusedDiscordServer("G1");

      return discord.sent.map(({ method, url }) => `${method} ${url}`);
    }).pipe(Effect.provide(Layer.mergeAll(pglitePrismaLayer(), discord.layer)));
  };

  it.effect.each(["active", "failed"] as const)(
    "keeps the bot while an import that is %s still holds the server",
    (status) =>
      Effect.gen(function* () {
        expect(yield* leaveFrom(status)).toStrictEqual([]);
      }),
  );

  it.effect.each(["completed", "cancelled"] as const)(
    "leaves a server that only a %s import used",
    (status) =>
      Effect.gen(function* () {
        expect(yield* leaveFrom(status)).toStrictEqual([
          `DELETE ${DISCORD_TEST_API}/users/@me/guilds/G1`,
        ]);
      }),
  );

  it.effect("leaves a server a failed import already let go of", () =>
    Effect.gen(function* () {
      expect(yield* leaveFrom("failed", new Date("2026-10-01T00:00:00.000Z"))).toStrictEqual([
        `DELETE ${DISCORD_TEST_API}/users/@me/guilds/G1`,
      ]);
    }),
  );
});
