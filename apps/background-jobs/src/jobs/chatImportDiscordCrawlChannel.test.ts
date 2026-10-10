import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Cause, Effect, Layer, Option, Ref } from "effect";
import { discordStubLayer } from "#chatImport/discord/crawl/testDiscord";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { ChatImportDiscordCrawlChannel } from "#jobs/chatImportDiscordCrawlChannel";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";

const IMPORT_ID = "discord-crawl-job";

const testLayer = Layer.mergeAll(
  MemorySchedulingNoop,
  createAllDbsLayer({ seed: true }),
  ChatImportSchedulingTest,
  discordStubLayer(() => ({ status: 400, body: { message: "Invalid Form Body", code: 50_035 } })),
);

const seed = Effect.fn("test.seedDiscordCrawlJob")(function* (provider: "slack" | "discord") {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider,
      source: "oauth",
      sourceWorkspaceId: "1000000000000000001",
      messagesStatus: "running",
      historyChannelsTotal: 1,
      groups: {
        create: {
          id: "group-crawl-job",
          name: "General",
          emoji: "💬",
          position: 0,
          confirmed: true,
          teamId: BRUNO_TEAM_ID,
        },
      },
    },
  });
  yield* db.chatImportChannel.create({
    data: {
      importId: IMPORT_ID,
      sourceChannelId: "C1",
      name: "general",
      groupId: "group-crawl-job",
    },
  });
});

const loadImport = Effect.flatMap(PrismaService, (db) =>
  db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } }),
);

const cursor = { importId: IMPORT_ID, channelId: "C1", phase: "messages" as const };

describe("ChatImportDiscordCrawlChannel", () => {
  it.effect("ignores imports that are not a Discord bot import", () =>
    Effect.gen(function* () {
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed("slack");
      yield* ChatImportDiscordCrawlChannel.run(cursor, Option.none());

      expect(yield* Ref.get(recorder)).toEqual([]);
      expect(yield* loadImport).toMatchObject({ historyChannelsDone: 0 });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("counts a channel whose crawl exhausted its attempts and completes the history", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* seed("discord");

      const failed = yield* ChatImportDiscordCrawlChannel.run(cursor, Option.none()).pipe(
        Effect.flip,
      );

      expect(failed).toMatchObject({ _tag: "DiscordRequestError", reason: "invalidRequest" });

      yield* ChatImportDiscordCrawlChannel.onFinalFailure?.(cursor, Cause.fail(failed)) ??
        Effect.void;

      expect(yield* loadImport).toMatchObject({
        historyChannelsDone: 1,
        historyChannelsFailed: 1,
        messagesStatus: "completed",
      });
      expect(
        Array.filterMap(yield* posthog.getCapturedEvents, ({ event, properties }) =>
          Option.liftPredicate(properties, () => event === "import_messages_completed"),
        ),
      ).toMatchObject([{ import_id: IMPORT_ID, provider: "discord", channels_failed: 1 }]);
    }).pipe(Effect.provide(testLayer)),
  );
});
