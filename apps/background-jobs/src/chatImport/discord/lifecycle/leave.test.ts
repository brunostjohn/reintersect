import type { ChatImportRow, ChatImportTrackStatus } from "#chatImport/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { makeSlackStub, S3TestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Exit, Layer, Ref } from "effect";
import { ChatImportServicesTest } from "#chatImport/chat/testFixtures";
import { discordStubLayer, TEST_GUILD_ID } from "#chatImport/discord/crawl/testDiscord";
import { leaveDiscordGuild } from "#chatImport/discord/lifecycle/leave";
import { leaveDiscordGuildOnceHistorySettled } from "#chatImport/discord/lifecycle/settled";
import { scheduleOwedDiscordLeaves } from "#chatImport/discord/lifecycle/sweep";
import { completeFileTrickle, finalizeChatImport } from "#chatImport/finalize";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { sweepTick } from "#chatImport/sweepTick";

const NOW = Date.parse("2026-10-03T12:00:00.000Z");
const TICK = sweepTick(NOW);
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);
const GONE_GUILD = "1000000000000000404";
const SHARED_GUILD = "1000000000000000500";

const slackLayer = Layer.succeed(Slack, Slack.make(makeSlackStub()));

const encryptionLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

const discordLayer = discordStubLayer(({ method, path }) => {
  if (method === "DELETE" && path === `/users/@me/guilds/${TEST_GUILD_ID}`) return { status: 204 };
  if (path === `/users/@me/guilds/${SHARED_GUILD}`) {
    return { status: 400, body: { message: "Must not leave a shared server", code: 0 } };
  }

  return { status: 404, body: { message: "Unknown Guild", code: 10_004 } };
});

const testLayer = Layer.mergeAll(
  ChatImportServicesTest,
  createAllDbsLayer({ seed: true }),
  ChatImportSchedulingTest,
  discordLayer,
  slackLayer,
  encryptionLayer,
  S3TestLayer,
);

interface SeedOptions {
  readonly id: string;
  readonly status?: ChatImportRow["status"];
  readonly source?: ChatImportRow["source"];
  readonly guildId?: string;
  readonly messagesStatus?: ChatImportTrackStatus;
  readonly filesStatus?: ChatImportTrackStatus;
  readonly botLeftAt?: Date;
  readonly updatedAt?: Date;
  readonly keepExport?: boolean;
}

const seedImport = Effect.fn("test.seedDiscordLeave")(function* ({
  id,
  status = "active",
  source = "oauth",
  guildId = TEST_GUILD_ID,
  messagesStatus = "completed",
  filesStatus = "completed",
  botLeftAt,
  updatedAt,
  keepExport = false,
}: SeedOptions) {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: status === "active" ? REINTERSECT_ORG_ID : null,
      provider: "discord",
      source,
      status,
      sourceWorkspaceId: guildId,
      snapshotStatus: "completed",
      proposalStatus: "completed",
      messagesStatus,
      filesStatus,
      botLeftAt: botLeftAt ?? null,
      keepExport,
      ...(updatedAt === undefined ? {} : { updatedAt }),
      exportParts: {
        create: {
          id: `${id}-part`,
          objectKey: `parts/${id}.zip`,
          fileName: "export.zip",
          sizeBytes: 1,
          status: "imported",
        },
      },
    },
  });
});

const loadImport = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.chatImport.findUniqueOrThrow({ where: { id } }));

const leaveCalls = Effect.flatMap(ChatImportSchedulingRecorder, Ref.get).pipe(
  Effect.map(Array.filter(({ job }) => job === "discordLeave")),
);

describe("leaveDiscordGuild", () => {
  it.effect("leaves the server once and treats an already gone server as left", () =>
    Effect.gen(function* () {
      yield* seedImport({ id: "leave-installed", status: "completed" });
      yield* seedImport({ id: "leave-gone", status: "cancelled", guildId: GONE_GUILD });
      yield* leaveDiscordGuild({ importId: "leave-installed" });
      yield* leaveDiscordGuild({ importId: "leave-gone" });

      expect((yield* loadImport("leave-installed")).botLeftAt).toBeInstanceOf(Date);
      expect((yield* loadImport("leave-gone")).botLeftAt).toBeInstanceOf(Date);
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("leaveDiscordGuild with a newer import of the same server", () => {
  it.effect("keeps the bot in the server and only releases the old import", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport({ id: "leave-old", status: "cancelled", guildId: SHARED_GUILD });
      yield* db.chatImport.create({
        data: {
          id: "leave-new",
          organizationId: SANDBOX_ORG_ID,
          activeOrganizationId: SANDBOX_ORG_ID,
          provider: "discord",
          source: "oauth",
          sourceWorkspaceId: SHARED_GUILD,
        },
      });
      yield* leaveDiscordGuild({ importId: "leave-old" });

      expect((yield* loadImport("leave-old")).botLeftAt).toBeInstanceOf(Date);
      expect((yield* loadImport("leave-new")).botLeftAt).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the bot while a failed import of the same server can reconnect", () =>
    Effect.gen(function* () {
      yield* seedImport({ id: "leave-old", status: "cancelled", guildId: SHARED_GUILD });
      yield* seedImport({ id: "leave-failed", status: "failed", guildId: SHARED_GUILD });
      yield* leaveDiscordGuild({ importId: "leave-old" });

      expect((yield* loadImport("leave-old")).botLeftAt).toBeInstanceOf(Date);
      expect((yield* loadImport("leave-failed")).botLeftAt).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves even when a completed import still names the server", () =>
    Effect.gen(function* () {
      yield* seedImport({ id: "leave-old", status: "cancelled", guildId: SHARED_GUILD });
      yield* seedImport({ id: "leave-done", status: "completed", guildId: SHARED_GUILD });

      const exit = yield* Effect.exit(leaveDiscordGuild({ importId: "leave-old" }));

      expect(exit).toStrictEqual(
        Exit.fail(
          expect.objectContaining({ _tag: "DiscordRequestError", operation: "leaveGuild" }),
        ),
      );
      expect((yield* loadImport("leave-old")).botLeftAt).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("leaving once the history settled", () => {
  it.effect("schedules the leave when the files finish, before memory seeding", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport({ id: "early-leave", filesStatus: "running" });
      yield* db.chatImport.update({
        where: { id: "early-leave" },
        data: { memoryStatus: "running" },
      });
      yield* completeFileTrickle("early-leave");

      expect(yield* leaveCalls).toEqual([{ job: "discordLeave", importId: "early-leave" }]);
      expect(yield* loadImport("early-leave")).toMatchObject({
        status: "active",
        filesStatus: "completed",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the bot while the history is still crawling", () =>
    Effect.gen(function* () {
      yield* seedImport({ id: "early-crawling", messagesStatus: "running" });
      yield* leaveDiscordGuildOnceHistorySettled("early-crawling");

      expect(yield* leaveCalls).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("finalizeChatImport for a Discord bot import", () => {
  it.effect("leaves the server only after the files track settled", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport({ id: "finalize-discord", filesStatus: "running" });

      expect(yield* finalizeChatImport({ importId: "finalize-discord", reason: "completed" })).toBe(
        false,
      );
      expect(yield* leaveCalls).toEqual([]);

      yield* db.chatImport.update({
        where: { id: "finalize-discord" },
        data: { filesStatus: "completed" },
      });

      expect(yield* finalizeChatImport({ importId: "finalize-discord", reason: "completed" })).toBe(
        true,
      );
      expect(yield* leaveCalls).toEqual([{ job: "discordLeave", importId: "finalize-discord" }]);
      expect(yield* loadImport("finalize-discord")).toMatchObject({
        status: "completed",
        activeOrganizationId: null,
        botLeftAt: null,
      });
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("finalizeChatImport for a Discord archive import", () => {
  it.effect("deletes the export parts once the files settled unless the export is kept", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport({ id: "archive-released", source: "export" });
      yield* finalizeChatImport({ importId: "archive-released", reason: "completed" });
      yield* seedImport({ id: "archive-kept", source: "export", keepExport: true });
      yield* finalizeChatImport({ importId: "archive-kept", reason: "completed" });

      const parts = yield* db.chatImportExportPart.findMany({
        where: { importId: { in: ["archive-released", "archive-kept"] } },
        orderBy: { importId: "asc" },
        select: { importId: true, objectDeletedAt: true },
      });

      expect(parts).toEqual([
        { importId: "archive-kept", objectDeletedAt: null },
        { importId: "archive-released", objectDeletedAt: expect.any(Date) },
      ]);
      expect(yield* leaveCalls).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("scheduleOwedDiscordLeaves", () => {
  it.effect("schedules a leave for released imports whose bot is still in the server", () =>
    Effect.gen(function* () {
      yield* seedImport({ id: "owed-cancelled", status: "cancelled", updatedAt: minutesAgo(45) });
      yield* seedImport({ id: "owed-failed", status: "failed", updatedAt: minutesAgo(45) });
      yield* seedImport({ id: "owed-recent", status: "cancelled", updatedAt: minutesAgo(5) });
      yield* seedImport({ id: "owed-active", updatedAt: minutesAgo(45) });
      yield* seedImport({
        id: "owed-left",
        status: "cancelled",
        botLeftAt: minutesAgo(50),
        updatedAt: minutesAgo(45),
      });
      yield* seedImport({
        id: "owed-archive",
        status: "cancelled",
        source: "export",
        updatedAt: minutesAgo(45),
      });

      expect(yield* scheduleOwedDiscordLeaves(TICK)).toBe(2);
      expect(yield* leaveCalls).toEqual([
        { job: "discordLeave", importId: "owed-cancelled", restartKey: TICK.restartKey },
        { job: "discordLeave", importId: "owed-failed", restartKey: TICK.restartKey },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});
