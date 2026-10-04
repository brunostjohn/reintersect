import type { ScheduleChatImportMemoryOptions } from "#memory/scheduling";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AgentEnvironmentEncryption, S3Service, Slack } from "@reintersect/effect/services";
import { makeSlackStub, S3TestLayer } from "@reintersect/effect/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import {
  Array,
  ConfigProvider,
  Context,
  Effect,
  Layer,
  Option,
  Redacted,
  Ref,
  Stream,
  TestClock,
} from "effect";
import { finalizeChatImport } from "#chatImport/finalize";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { sweepTick } from "#chatImport/sweepTick";
import { ChatImportSweep } from "#jobs/chatImportSweep";
import { MemoryScheduling } from "#memory/scheduling";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";

const IMPORT_ID = "slack-import-sweep";
const NOW = Date.parse("2026-09-24T12:00:00.000Z");
const { restartKey: RESTART_KEY } = sweepTick(NOW);
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);

class DeletedObjects extends Context.Tag("test/SweepDeletedObjects")<
  DeletedObjects,
  Ref.Ref<ReadonlyArray<string>>
>() {}

const unexpected = () => Effect.dieMessage("Unexpected Slack call");

const SlackLayer = Layer.succeed(
  Slack,
  Slack.make({
    ...makeSlackStub(),
    authorizeUrl: () => "",
    exchangeCode: unexpected,
    revokeToken: () => Effect.void,
    teamInfo: unexpected,
    listConversations: () => Stream.dieMessage("Unexpected Slack call"),
    listConversationMembers: unexpected,
    listUsers: () => Stream.dieMessage("Unexpected Slack call"),
    listEmoji: unexpected,
    listBookmarks: unexpected,
    searchMessages: unexpected,
    listPins: unexpected,
    postMessage: unexpected,
    downloadPrivateFile: unexpected,
    downloadImage: unexpected,
  }),
);

const objectStore = Layer.effect(
  S3Service,
  Effect.gen(function* () {
    const s3 = yield* S3Service;
    const deleted = yield* DeletedObjects;

    return S3Service.make({
      ...s3,
      deleteAgentAttachment: (key) => Ref.update(deleted, Array.append(key)),
    });
  }),
).pipe(
  Layer.provideMerge(Layer.effect(DeletedObjects, Ref.make<ReadonlyArray<string>>([]))),
  Layer.provide(S3TestLayer),
);

const EncryptionLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

const memoryRestarts: Array<ScheduleChatImportMemoryOptions> = [];

const MemorySchedulingRecorder = Layer.succeed(MemoryScheduling, {
  ...memorySchedulingNoop,
  scheduleChatImportMemory: (options) =>
    Effect.sync(() => {
      memoryRestarts.push(options);
    }),
});

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  EncryptionLayer,
  ChatImportSchedulingTest,
  MemorySchedulingRecorder,
  SlackLayer,
  objectStore,
);

const sweep = ChatImportSweep.run({}, Option.none());

const loadSweptImport = Effect.flatMap(PrismaService, (db) =>
  db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID }, include: { private: true } }),
);

const seedImport = Effect.fn("test.seedSweepImport")(function* (updatedAt: Date) {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW);
  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      messagesStatus: "running",
      filesStatus: "running",
      filesNextRunAt: minutesAgo(31),
      updatedAt,
    },
  });
});

const fileRow = (sourceFileId: string, status: "pending" | "downloading", updatedAt: Date) => ({
  importId: IMPORT_ID,
  sourceFileId,
  name: `${sourceFileId}.png`,
  mimetype: "image/png",
  sizeBytes: 5,
  firstMessageId: "sam_sweep",
  messageAt: minutesAgo(600),
  status,
  updatedAt,
});

describe("ChatImportSweep", () => {
  it.effect("restarts a stalled file chain and reclaims abandoned downloads", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seedImport(minutesAgo(31));
      yield* db.chatImportFile.createMany({
        data: [
          fileRow("F-stuck", "downloading", minutesAgo(16)),
          fileRow("F-busy", "downloading", minutesAgo(2)),
        ],
      });
      yield* sweep;

      const files = yield* db.chatImportFile.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceFileId: "asc" },
        select: { sourceFileId: true, status: true },
      });
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(files).toEqual([
        { sourceFileId: "F-busy", status: "downloading" },
        { sourceFileId: "F-stuck", status: "pending" },
      ]);
      expect(imported.filesNextRunAt).toEqual(new Date(NOW));
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "files", importId: IMPORT_ID, seq: NOW, delayMs: 0 },
      ]);

      yield* sweep;

      expect(yield* Ref.get(recorder)).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("deletes abandoned reservations and re-matches people who joined", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const deleted = yield* DeletedObjects;

      yield* seedImport(minutesAgo(5));

      const member = yield* db.member.findUniqueOrThrow({
        where: { id: BRUNO_MEMBER_ID },
        select: { userId: true, user: { select: { email: true } } },
      });

      yield* db.chatImportExportPart.createMany({
        data: [
          {
            id: "part-stale",
            importId: IMPORT_ID,
            objectKey: "parts/stale.zip",
            fileName: "stale.zip",
            sizeBytes: 1,
            createdAt: minutesAgo(25 * 60),
          },
          {
            id: "part-fresh",
            importId: IMPORT_ID,
            objectKey: "parts/fresh.zip",
            fileName: "fresh.zip",
            sizeBytes: 1,
            createdAt: minutesAgo(60),
          },
        ],
      });
      yield* db.chatImportPerson.create({
        data: {
          id: "person-joined",
          importId: IMPORT_ID,
          sourceUserId: "U1",
          displayName: "Bruno",
          inviteDecision: "invite",
          inviteStatus: "invited",
          contact: { create: { email: member.user.email.toUpperCase() } },
        },
      });
      yield* sweep;

      const parts = yield* db.chatImportExportPart.findMany({
        where: { importId: IMPORT_ID },
        select: { id: true },
      });
      const person = yield* db.chatImportPerson.findUniqueOrThrow({
        where: { id: "person-joined" },
      });

      expect(parts).toEqual([{ id: "part-fresh" }]);
      expect(yield* Ref.get(deleted)).toEqual(["parts/stale.zip"]);
      expect(person).toMatchObject({
        matchedMemberId: BRUNO_MEMBER_ID,
        matchedUserId: member.userId,
        inviteDecision: "existing",
        inviteStatus: "alreadyMember",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("restarts a circle promotion that stopped making progress", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const scheduledPromotions = Effect.flatMap(ChatImportSchedulingRecorder, Ref.get).pipe(
        Effect.map(Array.filter(({ job }) => job === "promote")),
      );

      yield* seedImport(minutesAgo(5));
      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: {
          messagesStatus: "completed",
          followUpsScheduledAt: minutesAgo(90),
          filesNextRunAt: minutesAgo(1),
          updatedAt: minutesAgo(5),
        },
      });
      yield* db.chatImportGroup.create({
        data: {
          importId: IMPORT_ID,
          name: "General",
          emoji: "💬",
          position: 0,
          confirmed: true,
          teamId: BRUNO_TEAM_ID,
        },
      });
      yield* db.chatArchiveMessage.create({
        data: {
          id: "sam_sweep_parent",
          organizationId: REINTERSECT_ORG_ID,
          importId: IMPORT_ID,
          teamId: BRUNO_TEAM_ID,
          sourceChannelId: "C1",
          provider: "slack" as const,
          sourceChannelName: "general",
          sourceMessageId: "1.1",
          kind: "threadParent",
          plainText: "Thread",
          createdAt: minutesAgo(600),
          importedAt: minutesAgo(90),
          promotedAt: minutesAgo(45),
        },
      });
      yield* sweep;

      expect(yield* scheduledPromotions).toEqual([
        { job: "promote", importId: IMPORT_ID, teamId: BRUNO_TEAM_ID, restartKey: RESTART_KEY },
      ]);

      yield* db.chatArchiveMessage.update({
        where: { id: "sam_sweep_parent" },
        data: { promotedAt: minutesAgo(10) },
      });
      yield* sweep;

      expect(yield* scheduledPromotions).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("closes a failed import after a week and revokes its token", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const encryption = yield* AgentEnvironmentEncryption;

      const tokenEnvelope = yield* encryption.encryptChatImportToken({
        importId: IMPORT_ID,
        token: Redacted.make("xoxp-sweep"),
      });

      yield* seedImport(minutesAgo(3 * 24 * 60));
      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: {
          status: "failed",
          messagesStatus: "failed",
          filesStatus: "idle",
          private: { create: { tokenEnvelope } },
          updatedAt: minutesAgo(3 * 24 * 60),
        },
      });
      yield* sweep;

      expect(yield* loadSweptImport).toMatchObject({
        status: "failed",
        activeOrganizationId: REINTERSECT_ORG_ID,
      });

      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { updatedAt: minutesAgo(8 * 24 * 60) },
      });
      yield* sweep;

      const imported = yield* loadSweptImport;

      expect(imported).toMatchObject({ status: "failed", activeOrganizationId: null });
      expect(imported.tokenRevokedAt).not.toBeNull();
      expect(imported.private?.tokenEnvelope).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("re-schedules the token revocation a lost cancel left behind, once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const encryption = yield* AgentEnvironmentEncryption;
      const recorder = yield* ChatImportSchedulingRecorder;

      const tokenEnvelope = yield* encryption.encryptChatImportToken({
        importId: IMPORT_ID,
        token: Redacted.make("xoxp-sweep"),
      });

      yield* seedImport(minutesAgo(45));
      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: {
          status: "cancelled",
          activeOrganizationId: null,
          private: { create: { tokenEnvelope } },
          updatedAt: minutesAgo(45),
        },
      });
      yield* sweep;

      expect(yield* Ref.get(recorder)).toEqual([
        { job: "finalize", importId: IMPORT_ID, reason: "cancelled", restartKey: RESTART_KEY },
      ]);

      const revoked = yield* finalizeChatImport({ importId: IMPORT_ID, reason: "cancelled" });
      const finalized = yield* loadSweptImport;
      const rerun = yield* finalizeChatImport({ importId: IMPORT_ID, reason: "cancelled" });

      expect(revoked).toBe(true);
      expect(finalized).toMatchObject({ status: "cancelled", private: { tokenEnvelope: null } });
      expect(finalized.tokenRevokedAt).not.toBeNull();
      expect(rerun).toBe(false);
      expect(yield* loadSweptImport).toEqual(finalized);

      yield* sweep;

      expect(yield* Ref.get(recorder)).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("restarts a stalled memory seed and gives up on one stuck for hours", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      memoryRestarts.length = 0;
      yield* seedImport(minutesAgo(45));
      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: {
          status: "completed",
          activeOrganizationId: null,
          messagesStatus: "completed",
          filesStatus: "completed",
          memoryStatus: "running",
          memoryUnitsDone: 20,
          updatedAt: minutesAgo(45),
        },
      });
      yield* sweep;

      expect(memoryRestarts).toEqual([
        { importId: IMPORT_ID, restartKey: RESTART_KEY, unitsDone: 20 },
      ]);

      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { updatedAt: minutesAgo(7 * 60) },
      });
      yield* Ref.set(recorder, []);
      yield* sweep;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported.memoryStatus).toBe("failed");
      expect(memoryRestarts).toHaveLength(1);
      expect(yield* Ref.get(recorder)).toContainEqual({
        job: "finalize",
        importId: IMPORT_ID,
        reason: "completed",
        restartKey: "memory",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("closes an import that has been idle for thirty days", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport(minutesAgo(31 * 24 * 60));
      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { filesStatus: "idle", messagesStatus: "idle", updatedAt: minutesAgo(31 * 24 * 60) },
      });
      yield* sweep;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({ status: "cancelled", activeOrganizationId: null });
    }).pipe(Effect.provide(testLayer)),
  );
});
