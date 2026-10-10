import type { ChatImportTrackStatus } from "#chatImport/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer, Ref } from "effect";
import { runDiscordHistory } from "#chatImport/discord/crawl/history";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";

const IMPORT_ID = "discord-history";

const testLayer = Layer.mergeAll(
  MemorySchedulingNoop,
  createAllDbsLayer({ seed: true }),
  ChatImportSchedulingTest,
);

interface SeedOptions {
  readonly extrasStatus: ChatImportTrackStatus;
  readonly messagesStatus: ChatImportTrackStatus;
  readonly channels: boolean;
}

const seed = Effect.fn("test.seedDiscordHistory")(function* ({
  extrasStatus,
  messagesStatus,
  channels,
}: SeedOptions) {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "discord",
      source: "oauth",
      sourceWorkspaceId: "1000000000000000001",
      windowDays: 30,
      circlesConfirmedAt: new Date("2026-09-30T00:00:00Z"),
      optionsConfirmedAt: new Date("2026-09-30T00:00:00Z"),
      circlesStatus: "completed",
      extrasStatus,
      messagesStatus,
      groups: {
        create: {
          id: "group-acme",
          name: "Acme",
          emoji: "💬",
          position: 0,
          confirmed: true,
          teamId: BRUNO_TEAM_ID,
        },
      },
    },
  });
  yield* db.chatImportChannel.createMany({
    data: channels
      ? [
          { importId: IMPORT_ID, sourceChannelId: "C1", name: "general", groupId: "group-acme" },
          {
            importId: IMPORT_ID,
            sourceChannelId: "C2",
            name: "help",
            kind: "forum",
            groupId: "group-acme",
          },
          {
            importId: IMPORT_ID,
            sourceChannelId: "C3",
            name: "random",
            decision: "skip",
            groupId: "group-acme",
          },
        ]
      : [],
  });
});

const loadImport = Effect.flatMap(PrismaService, (db) =>
  db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } }),
);

describe("runDiscordHistory", () => {
  it.effect("waits for the extras before converting any message", () =>
    Effect.gen(function* () {
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed({ extrasStatus: "running", messagesStatus: "queued", channels: true });
      yield* runDiscordHistory({ importId: IMPORT_ID });

      expect(yield* Ref.get(recorder)).toEqual([
        { job: "discordHistory", importId: IMPORT_ID, delayMs: 60_000 },
      ]);
      expect(yield* loadImport).toMatchObject({
        messagesStatus: "queued",
        historyChannelsTotal: 0,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("starts the track, the file downloads and one crawl per placed channel", () =>
    Effect.gen(function* () {
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed({ extrasStatus: "completed", messagesStatus: "queued", channels: true });
      yield* runDiscordHistory({ importId: IMPORT_ID });

      expect(yield* Ref.get(recorder)).toEqual([
        { job: "files", importId: IMPORT_ID, seq: 0, delayMs: 0 },
        { job: "discordCrawlChannel", importId: IMPORT_ID, channelId: "C1", phase: "messages" },
        { job: "discordCrawlChannel", importId: IMPORT_ID, channelId: "C2", phase: "threads" },
      ]);
      expect(yield* loadImport).toMatchObject({
        messagesStatus: "running",
        filesStatus: "running",
        historyChannelsTotal: 2,
        historyChannelsDone: 0,
        windowStartAt: expect.any(Date),
        messagesStartedAt: expect.any(Date),
      });

      yield* Ref.set(recorder, []);
      yield* runDiscordHistory({ importId: IMPORT_ID });

      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("restarts a stalled crawl only for the channels that never finished", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed({ extrasStatus: "completed", messagesStatus: "running", channels: true });
      yield* db.chatImportChannel.update({
        where: { importId_sourceChannelId: { importId: IMPORT_ID, sourceChannelId: "C1" } },
        data: { historyCrawledAt: new Date("2026-10-01T00:00:00Z") },
      });
      yield* runDiscordHistory({ importId: IMPORT_ID, restartKey: "sweep-1" });

      expect(
        Array.filter(yield* Ref.get(recorder), ({ job }) => job === "discordCrawlChannel"),
      ).toEqual([
        {
          job: "discordCrawlChannel",
          importId: IMPORT_ID,
          channelId: "C2",
          phase: "threads",
          restartKey: "sweep-1",
        },
      ]);
      expect(yield* loadImport).toMatchObject({
        historyChannelsTotal: 2,
        historyChannelsDone: 1,
        messagesStatus: "running",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("completes a restarted crawl whose channels all finished", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed({ extrasStatus: "completed", messagesStatus: "running", channels: true });
      yield* db.chatImportChannel.updateMany({
        where: { importId: IMPORT_ID },
        data: { historyCrawledAt: new Date("2026-10-01T00:00:00Z") },
      });
      yield* runDiscordHistory({ importId: IMPORT_ID, restartKey: "sweep-1" });

      expect(yield* loadImport).toMatchObject({
        historyChannelsTotal: 2,
        historyChannelsDone: 2,
        messagesStatus: "completed",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("clears the crawl marks of every placed channel when the history starts", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed({ extrasStatus: "completed", messagesStatus: "queued", channels: true });
      yield* db.chatImportChannel.updateMany({
        where: { importId: IMPORT_ID },
        data: { historyCrawledAt: new Date("2026-10-01T00:00:00Z") },
      });
      yield* runDiscordHistory({ importId: IMPORT_ID });

      const channels = yield* db.chatImportChannel.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceChannelId: "asc" },
        select: { sourceChannelId: true, historyCrawledAt: true },
      });

      expect(channels).toEqual([
        { sourceChannelId: "C1", historyCrawledAt: null },
        { sourceChannelId: "C2", historyCrawledAt: null },
        { sourceChannelId: "C3", historyCrawledAt: expect.any(Date) },
      ]);
      expect(yield* loadImport).toMatchObject({
        historyChannelsDone: 0,
        messagesStatus: "running",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("completes the track right away when no channel was placed", () =>
    Effect.gen(function* () {
      yield* seed({ extrasStatus: "skipped", messagesStatus: "queued", channels: false });
      yield* runDiscordHistory({ importId: IMPORT_ID });

      expect(yield* loadImport).toMatchObject({
        messagesStatus: "completed",
        historyChannelsTotal: 0,
      });
    }).pipe(Effect.provide(testLayer)),
  );
});
