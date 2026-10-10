import { BunFileSystem } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { buildDceExportZip } from "@reintersect/discord-export/testing";
import { S3Service } from "@reintersect/effect/services";
import { S3TestLayer } from "@reintersect/effect/test";
import {
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer, Ref, Stream } from "effect";
import { runDiscordExportInspect } from "#chatImport/discord/archive/inspect";
import {
  ARCHIVE_EXPORT,
  ARCHIVE_IDS,
  ARCHIVE_PEOPLE,
  exportEntry,
} from "#chatImport/discord/archive/testFixtures";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";

const IMPORT_ID = "discord-archive-inspect";

const { ada, grace, github } = ARCHIVE_PEOPLE;

const GENERAL_ONLY = {
  ...ARCHIVE_EXPORT,
  channels: Array.filter(ARCHIVE_EXPORT.channels, ({ id }) => id === ARCHIVE_IDS.general),
  threads: Array.filter(ARCHIVE_EXPORT.threads ?? [], ({ id }) => id === ARCHIVE_IDS.deployThread),
};

const FORUM_POST_FILE = exportEntry(ARCHIVE_EXPORT, ARCHIVE_IDS.forumPost);

const objectStore = Layer.effect(
  S3Service,
  Effect.gen(function* () {
    const s3 = yield* S3Service;

    const objects = new Map<string, Uint8Array>([
      ["parts/full.zip", yield* buildDceExportZip(ARCHIVE_EXPORT)],
      ["parts/general.zip", yield* buildDceExportZip(GENERAL_ONLY)],
      ["parts/forum-post.json", new TextEncoder().encode(FORUM_POST_FILE.content)],
      [
        "parts/other.zip",
        yield* buildDceExportZip({
          ...GENERAL_ONLY,
          guild: { id: ARCHIVE_IDS.otherGuild, name: "Other Guild" },
        }),
      ],
      [
        "parts/rendered.zip",
        yield* buildDceExportZip({
          ...GENERAL_ONLY,
          messages: [
            {
              channelId: ARCHIVE_IDS.general,
              id: ARCHIVE_IDS.greeting,
              author: ada,
              content: "Morning @Grace",
              fields: { mentions: [{ id: grace.id, name: grace.name }] },
            },
          ],
        }),
      ],
    ]);

    return S3Service.make({
      ...s3,
      streamObject: ({ key }) => Stream.make(objects.get(key) ?? new TextEncoder().encode("nope")),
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

interface SeedPart {
  readonly id: string;
  readonly objectKey: string;
  readonly fileName: string;
  readonly status: "uploaded" | "inspected";
  readonly sourceWorkspaceId?: string;
}

const seed = Effect.fn("test.seedDiscordInspect")(function* (parts: ReadonlyArray<SeedPart>) {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "discord",
      source: "export",
      windowDays: 30,
      exportParts: {
        create: Array.map(parts, (part, index) => ({
          ...part,
          sizeBytes: 1,
          createdAt: new Date(Date.UTC(2026, 8, 20, 0, index)),
        })),
      },
    },
  });
});

const zipPart = (id: string, objectKey: string): SeedPart => ({
  id,
  objectKey,
  fileName: `${id}.zip`,
  status: "uploaded",
});

const archiveRef = (partId: string, path: string) => `archive:${partId}/${path}`;

describe("runDiscordExportInspect", () => {
  it.effect("stores the server, channels, people, emoji and exact activity, then moves on", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed([zipPart("part-1", "parts/full.zip")]);
      yield* runDiscordExportInspect("part-1");

      const imported = yield* db.chatImport.findUniqueOrThrow({
        where: { id: IMPORT_ID },
        include: { private: true },
      });
      const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });
      const channels = yield* db.chatImportChannel.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceChannelId: "asc" },
      });
      const people = yield* db.chatImportPerson.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceUserId: "asc" },
      });

      expect(part).toMatchObject({
        status: "inspected",
        sourceWorkspaceId: ARCHIVE_IDS.guild,
        channelCount: 2,
        newestMessageAt: new Date("2026-09-11T10:00:00.000Z"),
      });
      expect(imported).toMatchObject({
        sourceWorkspaceId: ARCHIVE_IDS.guild,
        sourceWorkspaceName: "Acme Guild",
        sourceWorkspaceIconUrl: archiveRef("part-1", "Acme Guild_Files/icon-1234.png"),
        customEmojiCount: 1,
        channelCount: 2,
        personCount: 2,
        snapshotStatus: "completed",
        proposalStatus: "queued",
        wizardStep: "circles",
      });
      expect(imported.private?.emojiManifest).toEqual({
        partyparrot: archiveRef("part-1", "Acme Guild_Files/partyparrot-1.gif"),
      });
      expect(channels).toMatchObject([
        {
          sourceChannelId: ARCHIVE_IDS.general,
          name: "general",
          kind: "text",
          topic: "Company-wide chatter",
          categoryName: "Text Channels",
          sourceParentId: ARCHIVE_IDS.category,
          isGeneral: true,
          isPrivate: true,
          memberSourceIds: [ada.id, grace.id],
          membersUnknown: false,
          activeDaysInWindow: 3,
          recentMessageCount: 5,
          sampledMessageCount: 5,
          botMessageCount: 1,
          humanAuthorCount: 2,
          botNames: ["GitHub"],
          newestMessageAt: new Date("2026-09-11T10:00:00.000Z"),
          activityCoveredSince: new Date("2026-08-13T00:00:00.000Z"),
          postCount: null,
        },
        {
          sourceChannelId: ARCHIVE_IDS.help,
          name: "help",
          kind: "forum",
          isGeneral: false,
          memberSourceIds: [ada.id, grace.id],
          activeDaysInWindow: 2,
          recentMessageCount: 2,
          botMessageCount: 0,
          humanAuthorCount: 2,
          postCount: 1,
        },
      ]);
      expect(
        Array.map(people, ({ sourceUserId, displayName, username, avatarUrl, isBot }) => ({
          sourceUserId,
          displayName,
          username,
          avatarUrl,
          isBot,
        })),
      ).toEqual([
        {
          sourceUserId: ada.id,
          displayName: "Ada",
          username: "ada",
          avatarUrl: archiveRef("part-1", "Acme Guild_Files/ada-avatar.png"),
          isBot: false,
        },
        {
          sourceUserId: grace.id,
          displayName: "Grace",
          username: "grace",
          avatarUrl: null,
          isBot: false,
        },
        {
          sourceUserId: github.id,
          displayName: "GitHub",
          username: "GitHub",
          avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
          isBot: true,
        },
      ]);
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "memberSuggestions", importId: IMPORT_ID, run: "archive-0" },
        { job: "proposal", importId: IMPORT_ID, request: 0 },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("matches a person whose Discord account is linked to a member, then keeps it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const fabia = yield* db.member.findUniqueOrThrow({ where: { id: FABIA_MEMBER_ID } });

      yield* db.account.create({
        data: { userId: fabia.userId, providerId: "discord", accountId: ada.id },
      });
      yield* seed([zipPart("part-1", "parts/general.zip")]);
      yield* runDiscordExportInspect("part-1");
      yield* db.account.deleteMany({ where: { userId: fabia.userId, providerId: "discord" } });
      yield* db.chatImportExportPart.create({
        data: { ...zipPart("part-2", "parts/full.zip"), importId: IMPORT_ID, sizeBytes: 1 },
      });
      yield* runDiscordExportInspect("part-2");

      const people = yield* db.chatImportPerson.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceUserId: "asc" },
        select: {
          sourceUserId: true,
          matchedMemberId: true,
          matchedUserId: true,
          inviteDecision: true,
          inviteStatus: true,
        },
      });

      expect(people).toEqual([
        {
          sourceUserId: ada.id,
          matchedMemberId: FABIA_MEMBER_ID,
          matchedUserId: fabia.userId,
          inviteDecision: "existing",
          inviteStatus: "alreadyMember",
        },
        {
          sourceUserId: grace.id,
          matchedMemberId: null,
          matchedUserId: null,
          inviteDecision: "skip",
          inviteStatus: "notInvited",
        },
        {
          sourceUserId: github.id,
          matchedMemberId: null,
          matchedUserId: null,
          inviteDecision: "excluded",
          inviteStatus: "notInvited",
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("waits for every uploaded part, then merges a zip with a loose JSON file", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed([
        zipPart("part-1", "parts/general.zip"),
        {
          id: "part-2",
          objectKey: "parts/forum-post.json",
          fileName: FORUM_POST_FILE.name,
          status: "uploaded",
        },
      ]);
      yield* runDiscordExportInspect("part-1");

      const waiting = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const waitingChannels = yield* db.chatImportChannel.count({ where: { importId: IMPORT_ID } });

      expect(waiting).toMatchObject({ snapshotStatus: "idle", wizardStep: "connect" });
      expect(waitingChannels).toBe(0);

      yield* runDiscordExportInspect("part-2");

      const merged = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const channels = yield* db.chatImportChannel.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceChannelId: "asc" },
        select: { sourceChannelId: true, kind: true, postCount: true },
      });
      const parts = yield* db.chatImportExportPart.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { id: "asc" },
        select: { status: true, channelCount: true },
      });

      expect(merged).toMatchObject({ snapshotStatus: "completed", wizardStep: "circles" });
      expect(channels).toEqual([
        { sourceChannelId: ARCHIVE_IDS.general, kind: "text", postCount: null },
        { sourceChannelId: ARCHIVE_IDS.help, kind: "forum", postCount: 1 },
      ]);
      expect(parts).toEqual([
        { status: "inspected", channelCount: 1 },
        { status: "inspected", channelCount: 1 },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("rejects a part from another server than the parts already inspected", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed([
        {
          ...zipPart("part-1", "parts/other.zip"),
          status: "inspected",
          sourceWorkspaceId: ARCHIVE_IDS.otherGuild,
        },
        zipPart("part-2", "parts/full.zip"),
      ]);
      yield* runDiscordExportInspect("part-2");

      const rejected = yield* db.chatImportExportPart.findUniqueOrThrow({
        where: { id: "part-2" },
      });
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const channels = yield* db.chatImportChannel.findMany({
        where: { importId: IMPORT_ID },
        select: { sourceChannelId: true },
      });

      expect(rejected).toMatchObject({ status: "failed", failureCode: "exportWorkspaceMismatch" });
      expect(imported).toMatchObject({
        status: "active",
        sourceWorkspaceId: ARCHIVE_IDS.otherGuild,
        sourceWorkspaceName: "Other Guild",
        wizardStep: "circles",
      });
      expect(channels).toEqual([{ sourceChannelId: ARCHIVE_IDS.general }]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("rejects an export written with rendered markdown", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed([zipPart("part-1", "parts/rendered.zip")]);
      yield* runDiscordExportInspect("part-1");

      const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(part).toMatchObject({ status: "failed", failureCode: "exportMarkdownRendered" });
      expect(imported).toMatchObject({
        status: "failed",
        failedStage: "export",
        failureCode: "exportMarkdownRendered",
      });
      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks a file that is not an export as invalid", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed([zipPart("part-1", "parts/missing.zip")]);
      yield* runDiscordExportInspect("part-1");

      const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });

      expect(part).toMatchObject({ status: "failed", failureCode: "exportInvalid" });
    }).pipe(Effect.provide(testLayer)),
  );
});
