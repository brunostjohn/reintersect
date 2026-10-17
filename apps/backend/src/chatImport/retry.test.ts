import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { type Prisma, PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { ChatImportStateError } from "@reintersect/effect/errors";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { createTestPgliteLayer, createTestPrismaLayerUsingPglite } from "@reintersect/zero/test";
import { Effect, Exit, Layer, TestClock } from "effect";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { retryChatImport } from "./retry";

const NOW = Date.parse("2026-09-24T12:00:00.000Z");

const JOB_RETRY_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
};

const paid = new Paid({
  paid: true,
  org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
  member: {
    id: AUSTIN_MEMBER_ID,
    role: "owner",
    userId: AUSTIN_USER_ID,
    organizationId: REINTERSECT_ORG_ID,
    createdAt: new Date(0),
  },
  session: { userId: AUSTIN_USER_ID, activeOrganizationId: REINTERSECT_ORG_ID },
  user: { id: AUSTIN_USER_ID, email: "austin@example.com" },
});

const testLayer = Layer.mergeAll(
  PrismaService.Default.pipe(
    Layer.provide(
      createTestPrismaLayerUsingPglite().pipe(Layer.provideMerge(createTestPgliteLayer(true))),
    ),
  ),
  AnalyticsTestLayer,
  BackgroundJobsTestLayer,
);

const createFailedImport = (data: Partial<Prisma.ChatImportUncheckedCreateInput>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatImport.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        provider: "slack",
        source: "oauth",
        status: "failed",
        failureCode: "internal",
        ...data,
      },
    }),
  );

const createPart = (importId: string, status: "inspected" | "importing" | "imported") =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatImportExportPart.create({
      data: {
        importId,
        objectKey: `slack-exports/${importId}/${status}.zip`,
        fileName: `${status}.zip`,
        sizeBytes: 10,
        status,
      },
    }),
  );

const withAdmin = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer));

describe("retryChatImport", () => {
  it.effect("refuses imports that did not fail or need a new connection", () =>
    Effect.gen(function* () {
      const active = yield* Effect.flatMap(PrismaService, (db) =>
        db.chatImport.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            activeOrganizationId: REINTERSECT_ORG_ID,
            provider: "slack",
            source: "oauth",
          },
        }),
      );
      const revoked = yield* createFailedImport({
        failedStage: "files",
        failureCode: "authRevoked",
      });
      const oauth = yield* createFailedImport({ failedStage: "oauth" });
      const botRemoved = yield* createFailedImport({
        provider: "discord",
        failedStage: "messages",
        failureCode: "botRemoved",
      });
      const missingPermissions = yield* createFailedImport({
        provider: "discord",
        failedStage: "snapshot",
        failureCode: "missingPermissions",
      });

      expect(yield* Effect.exit(retryChatImport(active.id))).toStrictEqual(
        Exit.fail(new ChatImportStateError({ expected: "failed" })),
      );
      expect(yield* Effect.exit(retryChatImport(revoked.id))).toStrictEqual(
        Exit.fail(new ChatImportStateError({ expected: "reconnect" })),
      );
      expect(yield* Effect.exit(retryChatImport(oauth.id))).toStrictEqual(
        Exit.fail(new ChatImportStateError({ expected: "reconnect" })),
      );
      expect(yield* Effect.exit(retryChatImport(botRemoved.id))).toStrictEqual(
        Exit.fail(new ChatImportStateError({ expected: "reconnect" })),
      );
      expect(yield* Effect.exit(retryChatImport(missingPermissions.id))).toStrictEqual(
        Exit.fail(new ChatImportStateError({ expected: "reconnect" })),
      );
    }).pipe(withAdmin),
  );

  it.effect("keeps the import failed while another import holds the workspace", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const failed = yield* createFailedImport({ failedStage: "snapshot" });

      yield* db.chatImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          provider: "slack",
          source: "export",
        },
      });

      expect(yield* Effect.exit(retryChatImport(failed.id))).toStrictEqual(
        Exit.fail(new ChatImportStateError({ expected: "no other active import" })),
      );
      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: failed.id } })).toMatchObject({
        status: "failed",
        failedStage: "snapshot",
        failureCode: "internal",
      });
    }).pipe(withAdmin),
  );

  it.effect("reactivates a failed snapshot and schedules it again", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      yield* TestClock.setTime(NOW);

      const failed = yield* createFailedImport({
        failedStage: "snapshot",
        snapshotStatus: "failed",
      });

      expect(yield* retryChatImport(failed.id)).toStrictEqual({ importId: failed.id });
      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: failed.id } })).toMatchObject({
        status: "active",
        activeOrganizationId: REINTERSECT_ORG_ID,
        failedStage: null,
        failureCode: null,
        snapshotStatus: "queued",
      });
      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "chat-import-snapshot",
          payload: { importId: failed.id },
          idempotencyKey: `${failed.id}-retry-${NOW}`,
          options: JOB_RETRY_OPTIONS,
        },
      ]);
    }).pipe(withAdmin),
  );

  it.effect("numbers proposal retries and stops at the cap", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const failed = yield* createFailedImport({
        failedStage: "proposal",
        proposalStatus: "failed",
        private: { create: { proposalRequestCount: 1 } },
      });

      yield* retryChatImport(failed.id);

      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: failed.id } })).toMatchObject({
        status: "active",
        proposalStatus: "queued",
      });
      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "chat-import-propose-circles",
          payload: { importId: failed.id, request: 1 },
          idempotencyKey: `${failed.id}-1`,
          options: JOB_RETRY_OPTIONS,
        },
      ]);

      const exhausted = yield* createFailedImport({
        failedStage: "proposal",
        private: { create: { proposalRequestCount: 3 } },
      });

      yield* db.chatImport.update({
        where: { id: failed.id },
        data: { status: "completed", activeOrganizationId: null },
      });

      expect(yield* Effect.exit(retryChatImport(exhausted.id))).toStrictEqual(
        Exit.fail(new ChatImportStateError({ expected: "proposal retries left" })),
      );
      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: exhausted.id } })).toMatchObject(
        { status: "failed" },
      );
    }).pipe(withAdmin),
  );

  it.effect("requeues circle creation for a failed import still holding its workspace", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      yield* TestClock.setTime(NOW);

      const failed = yield* createFailedImport({
        activeOrganizationId: REINTERSECT_ORG_ID,
        failedStage: "circles",
        circlesStatus: "failed",
        circlesConfirmedAt: new Date(NOW),
      });

      expect(yield* retryChatImport(failed.id)).toStrictEqual({ importId: failed.id });
      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: failed.id } })).toMatchObject({
        status: "active",
        activeOrganizationId: REINTERSECT_ORG_ID,
        failedStage: null,
        failureCode: null,
        circlesStatus: "queued",
      });
      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "chat-import-create-circles",
          payload: { importId: failed.id },
          idempotencyKey: `${failed.id}-circles-retry-${NOW}`,
          options: JOB_RETRY_OPTIONS,
        },
      ]);
    }).pipe(withAdmin),
  );

  it.effect("requeues unfinished message parts", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      yield* TestClock.setTime(NOW);

      const failed = yield* createFailedImport({
        failedStage: "messages",
        messagesStatus: "failed",
      });
      const inspected = yield* createPart(failed.id, "inspected");
      const importing = yield* createPart(failed.id, "importing");

      yield* createPart(failed.id, "imported");
      yield* retryChatImport(failed.id);

      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: failed.id } })).toMatchObject({
        status: "active",
        messagesStatus: "queued",
      });
      expect(
        (yield* jobs.getScheduledJobs).map(({ jobId, payload, idempotencyKey }) => ({
          jobId,
          payload,
          idempotencyKey,
        })),
      ).toStrictEqual(
        expect.arrayContaining([
          {
            jobId: "chat-import-messages",
            payload: { partId: inspected.id },
            idempotencyKey: `${inspected.id}-retry-${NOW}`,
          },
          {
            jobId: "chat-import-messages",
            payload: { partId: importing.id },
            idempotencyKey: `${importing.id}-retry-${NOW}`,
          },
        ]),
      );
      expect(yield* jobs.getScheduledJobs).toHaveLength(2);
    }).pipe(withAdmin),
  );

  it.effect("restarts a Discord history crawl for the channels it has not finished", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      yield* TestClock.setTime(NOW);

      const failed = yield* createFailedImport({
        provider: "discord",
        failedStage: "messages",
        messagesStatus: "failed",
        sourceWorkspaceId: "G1",
      });

      yield* retryChatImport(failed.id);

      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: failed.id } })).toMatchObject({
        status: "active",
        messagesStatus: "running",
      });
      expect(
        (yield* jobs.getScheduledJobs).map(({ jobId, payload, idempotencyKey }) => ({
          jobId,
          payload,
          idempotencyKey,
        })),
      ).toStrictEqual([
        {
          jobId: "chat-import-discord-history",
          payload: { importId: failed.id, restartKey: `retry-${NOW}` },
          idempotencyKey: `${failed.id}-history-retry-${NOW}`,
        },
      ]);
    }).pipe(withAdmin),
  );

  it.effect("restarts the file trickle immediately", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      yield* TestClock.setTime(NOW);

      const failed = yield* createFailedImport({ failedStage: "files", filesStatus: "failed" });

      yield* retryChatImport(failed.id);

      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: failed.id } })).toMatchObject({
        status: "active",
        filesStatus: "running",
        filesNextRunAt: new Date(NOW),
      });
      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "chat-import-files",
          payload: { importId: failed.id, seq: NOW },
          idempotencyKey: `${failed.id}-${NOW}`,
          options: { delay: 0, ...JOB_RETRY_OPTIONS },
        },
      ]);
    }).pipe(withAdmin),
  );

  it.effect("reopens a failed export for a new upload without scheduling work", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const failed = yield* createFailedImport({
        source: "export",
        failedStage: "export",
        failureCode: "exportInvalid",
        messagesStatus: "failed",
      });

      yield* retryChatImport(failed.id);

      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: failed.id } })).toMatchObject({
        status: "active",
        messagesStatus: "idle",
        failureCode: null,
      });
      expect(yield* jobs.getScheduledJobs).toStrictEqual([]);
    }).pipe(withAdmin),
  );

  it.effect("schedules finalize again for a failed finalize", () =>
    Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;

      yield* TestClock.setTime(NOW);

      const failed = yield* createFailedImport({ failedStage: "finalize" });

      yield* retryChatImport(failed.id);

      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "chat-import-finalize",
          payload: { importId: failed.id, reason: "completed" },
          idempotencyKey: `${failed.id}-completed-retry-${NOW}`,
          options: JOB_RETRY_OPTIONS,
        },
      ]);
    }).pipe(withAdmin),
  );
});
