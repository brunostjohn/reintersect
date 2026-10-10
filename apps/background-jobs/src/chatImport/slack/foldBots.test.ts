import { BunFileSystem } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { PosthogTest, S3TestLayer } from "@reintersect/effect/test";
import { buildExportZip, type ExportZipDayFile } from "@reintersect/slack-export/testing";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Ref, Stream } from "effect";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { ChatImportMessages } from "#jobs/chatImportMessages";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";

const IMPORT_ID = "chat-import-fold-messages";

const ts = (iso: string) => `${Date.parse(iso) / 1000}.000100`;

const pagerDuty = (text: string, iso: string) => ({
  type: "message",
  subtype: "bot_message",
  bot_id: "B_PD",
  bot_profile: { name: "PagerDuty", icons: { image_72: "https://avatars.slack.test/pd.png" } },
  text,
  ts: ts(iso),
});

const DAY_FILES: ReadonlyArray<ExportZipDayFile> = [
  {
    folder: "incident-db",
    date: "2026-03-02",
    messages: [
      pagerDuty("Triggered: primary database unreachable", "2026-03-02T09:00:00.000Z"),
      {
        type: "message",
        user: "U1",
        text: "The primary database is down",
        ts: ts("2026-03-02T09:01:00.000Z"),
      },
      {
        type: "message",
        subtype: "bot_message",
        bot_id: "B_GIF",
        username: "giphy",
        text: "/giphy this is fine",
        ts: ts("2026-03-02T09:02:00.000Z"),
      },
      { type: "message", user: "U1", text: "Failing over", ts: ts("2026-03-02T09:05:00.000Z") },
    ],
  },
  {
    folder: "incident-db",
    date: "2026-03-03",
    messages: [pagerDuty("Resolved: primary database reachable", "2026-03-03T08:00:00.000Z")],
  },
  {
    folder: "general",
    date: "2026-03-02",
    messages: [
      { type: "message", user: "U1", text: "Too old", ts: ts("2026-03-02T10:00:00.000Z") },
      { type: "message", bot_id: "B_PD", text: "Triggered", ts: ts("2026-03-02T10:01:00.000Z") },
    ],
  },
];

const objectStore = Layer.effect(
  S3Service,
  Effect.gen(function* () {
    const s3 = yield* S3Service;

    const zip = yield* buildExportZip({
      channels: [
        { id: "C1", name: "general", is_general: true },
        { id: "C3", name: "incident-db", is_archived: true },
      ],
      dayFiles: DAY_FILES,
    });

    return S3Service.make({
      ...s3,
      streamObject: () => Stream.make(zip),
      deleteAgentAttachment: () => Effect.void,
    });
  }),
).pipe(Layer.provide(S3TestLayer));

const testLayer = Layer.mergeAll(
  MemorySchedulingNoop,
  createAllDbsLayer({ seed: true }),
  ChatImportSchedulingTest,
  objectStore,
  BunFileSystem.layer,
);

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      windowDays: 30,
      messagesStatus: "queued",
      circlesConfirmedAt: new Date("2026-09-20T00:00:00.000Z"),
      optionsConfirmedAt: new Date("2026-09-20T00:00:00.000Z"),
      groups: {
        create: {
          id: "group-general",
          name: "General",
          emoji: "💬",
          position: 0,
          confirmed: true,
          teamId: BRUNO_TEAM_ID,
        },
      },
      exportParts: {
        create: {
          id: "part-1",
          objectKey: "parts/1.zip",
          fileName: "part-1.zip",
          sizeBytes: 1,
          status: "inspected",
          newestMessageAt: new Date("2026-09-11T00:00:00.000Z"),
          uploadedAt: new Date("2026-09-20T00:00:00.000Z"),
        },
      },
    },
  });
  yield* db.chatImportChannel.createMany({
    data: [
      { importId: IMPORT_ID, sourceChannelId: "C1", name: "general", groupId: "group-general" },
      {
        importId: IMPORT_ID,
        sourceChannelId: "C3",
        name: "incident-db",
        groupId: "group-general",
        decision: "fold",
        isArchived: true,
      },
    ],
  });
  yield* db.chatImportPerson.create({
    data: {
      importId: IMPORT_ID,
      sourceUserId: "U1",
      displayName: "Bruno",
      matchedMemberId: BRUNO_MEMBER_ID,
      inviteDecision: "existing",
    },
  });
});

describe("folded channel messages", () => {
  it.effect("reads the whole history with timeline bots and drops chatty ones", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed;
      yield* ChatImportMessages.run({ partId: "part-1" }, Option.none());

      const rows = yield* db.chatArchiveMessage.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { createdAt: "asc" },
        include: { author: { select: { sourceUserId: true } } },
      });
      const people = yield* db.chatImportPerson.findMany({
        where: { importId: IMPORT_ID, isPlaceholder: true },
      });

      expect(
        Array.map(rows, ({ sourceChannelId, plainText, outsideWindow, author }) => [
          sourceChannelId,
          plainText,
          outsideWindow,
          author?.sourceUserId,
        ]),
      ).toEqual([
        ["C3", "Triggered: primary database unreachable", false, "B_PD"],
        ["C3", "The primary database is down", false, "U1"],
        ["C3", "Failing over", false, "U1"],
        ["C3", "Resolved: primary database reachable", false, "B_PD"],
      ]);
      expect(people).toMatchObject([
        {
          sourceUserId: "B_PD",
          displayName: "PagerDuty",
          avatarUrl: "https://avatars.slack.test/pd.png",
          isBot: true,
          inviteDecision: "excluded",
        },
      ]);
      expect((yield* Ref.get(recorder)).map(({ job }) => job)).not.toContain("fold");
      expect((yield* Ref.get(recorder)).map(({ job }) => job)).not.toContain("promote");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("imports a still-live fold channel as ordinary content and records why", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;
      const posthog = yield* PosthogTest;

      yield* seed;
      yield* db.chatImportChannel.updateMany({
        where: { importId: IMPORT_ID, sourceChannelId: "C3" },
        data: { isArchived: false, newestMessageAt: new Date("2026-09-10T00:00:00.000Z") },
      });
      yield* ChatImportMessages.run({ partId: "part-1" }, Option.none());

      const channel = yield* db.chatImportChannel.findUniqueOrThrow({
        where: { importId_sourceChannelId: { importId: IMPORT_ID, sourceChannelId: "C3" } },
      });
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_channel_folded",
      );

      expect(channel).toMatchObject({ decision: "fold", foldSkipReason: "stillLive" });
      expect(yield* db.chatArchiveMessage.count({ where: { importId: IMPORT_ID } })).toBe(0);
      expect(
        yield* db.chatImportPerson.count({ where: { importId: IMPORT_ID, isPlaceholder: true } }),
      ).toBe(0);
      expect(Array.map(yield* Ref.get(recorder), ({ job }) => job)).not.toContain("fold");
      expect(Array.map(events, ({ properties }) => properties?.outcome)).toEqual(["still_live"]);
    }).pipe(Effect.provide(testLayer)),
  );
});
