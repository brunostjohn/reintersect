import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { ChatImportStateError, S3DeleteCause, S3Error } from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { createTestPgliteLayer, createTestPrismaLayerUsingPglite } from "@reintersect/zero/test";
import { Effect, Exit, Layer, Option } from "effect";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import {
  cancelChatImport,
  confirmChatImportOptions,
  dismissChatImport,
  retryChatImportCircleProposal,
} from "./options";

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

const makeStorage = (failDeletes = false) => {
  const deleted: string[] = [];

  const layer = Layer.succeed(S3Service, {
    deleteAgentAttachment: (key: string) =>
      failDeletes
        ? Effect.fail(new S3Error({ cause: new S3DeleteCause({ originalError: Option.none() }) }))
        : Effect.sync(() => {
            deleted.push(key);
          }),
  } as unknown as S3Service);

  return { deleted, layer };
};

const testLayer = (storage: Layer.Layer<S3Service>) =>
  Layer.mergeAll(
    PrismaService.Default.pipe(
      Layer.provide(
        createTestPrismaLayerUsingPglite().pipe(Layer.provideMerge(createTestPgliteLayer(true))),
      ),
    ),
    AnalyticsTestLayer,
    BackgroundJobsTestLayer,
    storage,
  );

interface CreateImportOptions {
  readonly tokenEnvelope?: string;
  readonly status?: "active" | "completed" | "failed" | "cancelled";
}

const createImport = ({ tokenEnvelope, status = "active" }: CreateImportOptions = {}) =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatImport.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        activeOrganizationId: status === "active" ? REINTERSECT_ORG_ID : null,
        provider: "slack",
        source: "oauth",
        status,
        wizardStep: "extras",
        private: tokenEnvelope === undefined ? undefined : { create: { tokenEnvelope } },
      },
    }),
  );

const createPart = (importId: string, status: "uploaded" | "inspected" | "imported") =>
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

describe("confirmChatImportOptions", () => {
  it.effect("saves the options and schedules extras and inspected parts", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const chatImport = yield* createImport({ tokenEnvelope: "envelope" });
      const inspected = yield* createPart(chatImport.id, "inspected");

      yield* createPart(chatImport.id, "uploaded");

      const options = {
        importId: chatImport.id,
        windowDays: 30 as const,
        includeBookmarks: true,
        includePins: false,
        includeEmoji: false,
        includeMemory: true,
      };

      expect(yield* confirmChatImportOptions(options)).toStrictEqual({
        importId: chatImport.id,
      });
      expect(yield* confirmChatImportOptions(options)).toStrictEqual({
        importId: chatImport.id,
      });

      const row = yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } });

      expect(row).toMatchObject({
        windowDays: 30,
        includeBookmarks: true,
        includePins: false,
        includeEmoji: false,
        includeMemory: true,
        wizardStep: "export",
        extrasStatus: "queued",
      });
      expect(row.optionsConfirmedAt).not.toBeNull();
      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "chat-import-extras",
          payload: { importId: chatImport.id },
          idempotencyKey: chatImport.id,
          options: JOB_RETRY_OPTIONS,
        },
        {
          jobId: "chat-import-messages",
          payload: { partId: inspected.id },
          idempotencyKey: inspected.id,
          options: JOB_RETRY_OPTIONS,
        },
      ]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("skips extras without a Slack connection", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const chatImport = yield* createImport();

      yield* confirmChatImportOptions({
        importId: chatImport.id,
        windowDays: 90,
        includeBookmarks: true,
        includePins: true,
        includeEmoji: true,
        includeMemory: true,
      });

      expect(
        yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } }),
      ).toMatchObject({ extrasStatus: "skipped", wizardStep: "export" });
      expect(yield* jobs.getScheduledJobs).toStrictEqual([]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("clamps a 90 day window to 30 days for a workspace without a paid plan", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.subscription.deleteMany({ where: { referenceId: REINTERSECT_ORG_ID } });
      yield* db.subscription.create({
        data: {
          id: "slack-options-trial",
          plan: "team",
          referenceId: REINTERSECT_ORG_ID,
          status: "trialing",
          trialEnd: new Date(Date.now() + 86_400_000),
        },
      });

      const chatImport = yield* createImport();

      yield* confirmChatImportOptions({
        importId: chatImport.id,
        windowDays: 90,
        includeBookmarks: false,
        includePins: false,
        includeEmoji: false,
        includeMemory: false,
      });

      expect(
        yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } }),
      ).toMatchObject({ windowDays: 30, includeMemory: false });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("keeps a 90 day window for a paid workspace", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.subscription.deleteMany({ where: { referenceId: REINTERSECT_ORG_ID } });
      yield* db.subscription.create({
        data: {
          id: "slack-options-paid",
          plan: "team",
          referenceId: REINTERSECT_ORG_ID,
          status: "active",
        },
      });

      const chatImport = yield* createImport();

      yield* confirmChatImportOptions({
        importId: chatImport.id,
        windowDays: 90,
        includeBookmarks: false,
        includePins: false,
        includeEmoji: false,
        includeMemory: true,
      });

      expect(
        yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } }),
      ).toMatchObject({ windowDays: 90, includeMemory: true });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });
});

describe("cancelChatImport", () => {
  it.effect("releases the workspace, finalizes and deletes unimported parts", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const chatImport = yield* createImport({ tokenEnvelope: "envelope" });
      const uploaded = yield* createPart(chatImport.id, "uploaded");
      const imported = yield* createPart(chatImport.id, "imported");

      expect(yield* cancelChatImport(chatImport.id)).toStrictEqual({
        importId: chatImport.id,
      });
      expect(yield* cancelChatImport(chatImport.id)).toStrictEqual({
        importId: chatImport.id,
      });

      expect(
        yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } }),
      ).toMatchObject({ status: "cancelled", activeOrganizationId: null });
      expect(storage.deleted).toStrictEqual([uploaded.objectKey]);
      expect(
        (yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: uploaded.id } }))
          .objectDeletedAt,
      ).not.toBeNull();
      expect(
        (yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: imported.id } }))
          .objectDeletedAt,
      ).toBeNull();
      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "chat-import-finalize",
          payload: { importId: chatImport.id, reason: "cancelled" },
          idempotencyKey: `${chatImport.id}-cancelled`,
          options: JOB_RETRY_OPTIONS,
        },
      ]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("keeps cancelling when storage cleanup fails", () => {
    const storage = makeStorage(true);

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* createImport();
      const part = yield* createPart(chatImport.id, "uploaded");

      yield* cancelChatImport(chatImport.id);

      expect(
        (yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: part.id } }))
          .objectDeletedAt,
      ).toBeNull();
      expect(
        yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } }),
      ).toMatchObject({ status: "cancelled" });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("cancels a failed import so its token and workspace are released", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const chatImport = yield* createImport({ tokenEnvelope: "envelope", status: "failed" });

      yield* db.chatImport.update({
        where: { id: chatImport.id },
        data: { activeOrganizationId: REINTERSECT_ORG_ID },
      });

      expect(yield* cancelChatImport(chatImport.id)).toStrictEqual({
        importId: chatImport.id,
      });
      expect(
        yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } }),
      ).toMatchObject({ status: "cancelled", activeOrganizationId: null });
      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "chat-import-finalize",
          payload: { importId: chatImport.id, reason: "cancelled" },
          idempotencyKey: `${chatImport.id}-cancelled`,
          options: JOB_RETRY_OPTIONS,
        },
      ]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("leaves a completed import alone", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const chatImport = yield* createImport({ status: "completed" });

      expect(yield* cancelChatImport(chatImport.id)).toStrictEqual({
        importId: chatImport.id,
      });
      expect(
        yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } }),
      ).toMatchObject({ status: "completed" });
      expect(yield* jobs.getScheduledJobs).toStrictEqual([]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });
});

describe("dismissChatImport", () => {
  it.effect("dismissing a failed import releases the workspace and revokes its token", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const chatImport = yield* createImport({ tokenEnvelope: "envelope", status: "failed" });

      yield* db.chatImport.update({
        where: { id: chatImport.id },
        data: { activeOrganizationId: REINTERSECT_ORG_ID },
      });

      expect(yield* dismissChatImport(chatImport.id)).toStrictEqual({
        importId: chatImport.id,
      });
      expect(
        yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } }),
      ).toMatchObject({ status: "failed", activeOrganizationId: null });
      expect(
        (yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } })).dismissedAt,
      ).not.toBeNull();
      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "chat-import-finalize",
          payload: { importId: chatImport.id, reason: "cancelled" },
          idempotencyKey: `${chatImport.id}-cancelled`,
          options: JOB_RETRY_OPTIONS,
        },
      ]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("dismisses only finished imports", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const active = yield* createImport();
      const exit = yield* Effect.exit(dismissChatImport(active.id));

      expect(exit).toStrictEqual(Exit.fail(new ChatImportStateError({ expected: "completed" })));

      const completed = yield* createImport({ status: "completed" });

      yield* dismissChatImport(completed.id);

      expect(
        (yield* db.chatImport.findUniqueOrThrow({ where: { id: completed.id } })).dismissedAt,
      ).not.toBeNull();
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });
});

describe("retryChatImportCircleProposal", () => {
  it.effect("schedules numbered proposal requests and stops after three", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const chatImport = yield* createImport({ tokenEnvelope: "envelope" });

      yield* db.chatImportPrivate.update({
        where: { importId: chatImport.id },
        data: { proposalRequestCount: 1 },
      });

      yield* retryChatImportCircleProposal(chatImport.id);
      yield* retryChatImportCircleProposal(chatImport.id);

      const exhausted = yield* Effect.exit(retryChatImportCircleProposal(chatImport.id));

      expect(exhausted).toStrictEqual(
        Exit.fail(new ChatImportStateError({ expected: "proposal retries remaining" })),
      );
      expect(
        yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } }),
      ).toMatchObject({ proposalStatus: "queued" });
      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "chat-import-propose-circles",
          payload: { importId: chatImport.id, request: 1 },
          idempotencyKey: `${chatImport.id}-1`,
          options: JOB_RETRY_OPTIONS,
        },
        {
          jobId: "chat-import-propose-circles",
          payload: { importId: chatImport.id, request: 2 },
          idempotencyKey: `${chatImport.id}-2`,
          options: JOB_RETRY_OPTIONS,
        },
      ]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("refuses once the circles are confirmed", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* createImport();

      yield* db.chatImport.update({
        where: { id: chatImport.id },
        data: { circlesConfirmedAt: new Date() },
      });

      const exit = yield* Effect.exit(retryChatImportCircleProposal(chatImport.id));

      expect(exit).toStrictEqual(Exit.fail(new ChatImportStateError({ expected: "circles" })));
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });
});
