import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { S3DeleteCause, S3Error, SlackImportStateError } from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { Effect, Exit, Layer, Option } from "effect";
import { createTestPgliteLayer, createTestPrismaLayerUsingPglite } from "#__test__/index";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import {
  cancelSlackImport,
  confirmSlackImportOptions,
  dismissSlackImport,
  retrySlackCircleProposal,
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
    db.slackImport.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        activeOrganizationId: status === "active" ? REINTERSECT_ORG_ID : null,
        source: "oauth",
        status,
        wizardStep: "extras",
        private: tokenEnvelope === undefined ? undefined : { create: { tokenEnvelope } },
      },
    }),
  );

const createPart = (importId: string, status: "uploaded" | "inspected" | "imported") =>
  Effect.flatMap(PrismaService, (db) =>
    db.slackImportExportPart.create({
      data: {
        importId,
        objectKey: `slack-exports/${importId}/${status}.zip`,
        fileName: `${status}.zip`,
        sizeBytes: 10,
        status,
      },
    }),
  );

describe("confirmSlackImportOptions", () => {
  it.effect("saves the options and schedules extras and inspected parts", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const slackImport = yield* createImport({ tokenEnvelope: "envelope" });
      const inspected = yield* createPart(slackImport.id, "inspected");

      yield* createPart(slackImport.id, "uploaded");

      const options = {
        importId: slackImport.id,
        windowDays: 30 as const,
        includeBookmarks: true,
        includePins: false,
        includeEmoji: false,
        includeMemory: true,
      };

      expect(yield* confirmSlackImportOptions(options)).toStrictEqual({
        importId: slackImport.id,
      });
      expect(yield* confirmSlackImportOptions(options)).toStrictEqual({
        importId: slackImport.id,
      });

      const row = yield* db.slackImport.findUniqueOrThrow({ where: { id: slackImport.id } });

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
          jobId: "slack-import-extras",
          payload: { importId: slackImport.id },
          idempotencyKey: slackImport.id,
          options: JOB_RETRY_OPTIONS,
        },
        {
          jobId: "slack-import-messages",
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

      const slackImport = yield* createImport();

      yield* confirmSlackImportOptions({
        importId: slackImport.id,
        windowDays: 90,
        includeBookmarks: true,
        includePins: true,
        includeEmoji: true,
        includeMemory: true,
      });

      expect(
        yield* db.slackImport.findUniqueOrThrow({ where: { id: slackImport.id } }),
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

      const slackImport = yield* createImport();

      yield* confirmSlackImportOptions({
        importId: slackImport.id,
        windowDays: 90,
        includeBookmarks: false,
        includePins: false,
        includeEmoji: false,
        includeMemory: false,
      });

      expect(
        yield* db.slackImport.findUniqueOrThrow({ where: { id: slackImport.id } }),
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

      const slackImport = yield* createImport();

      yield* confirmSlackImportOptions({
        importId: slackImport.id,
        windowDays: 90,
        includeBookmarks: false,
        includePins: false,
        includeEmoji: false,
        includeMemory: true,
      });

      expect(
        yield* db.slackImport.findUniqueOrThrow({ where: { id: slackImport.id } }),
      ).toMatchObject({ windowDays: 90, includeMemory: true });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });
});

describe("cancelSlackImport", () => {
  it.effect("releases the workspace, finalizes and deletes unimported parts", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const slackImport = yield* createImport({ tokenEnvelope: "envelope" });
      const uploaded = yield* createPart(slackImport.id, "uploaded");
      const imported = yield* createPart(slackImport.id, "imported");

      expect(yield* cancelSlackImport(slackImport.id)).toStrictEqual({
        importId: slackImport.id,
      });
      expect(yield* cancelSlackImport(slackImport.id)).toStrictEqual({
        importId: slackImport.id,
      });

      expect(
        yield* db.slackImport.findUniqueOrThrow({ where: { id: slackImport.id } }),
      ).toMatchObject({ status: "cancelled", activeOrganizationId: null });
      expect(storage.deleted).toStrictEqual([uploaded.objectKey]);
      expect(
        (yield* db.slackImportExportPart.findUniqueOrThrow({ where: { id: uploaded.id } }))
          .objectDeletedAt,
      ).not.toBeNull();
      expect(
        (yield* db.slackImportExportPart.findUniqueOrThrow({ where: { id: imported.id } }))
          .objectDeletedAt,
      ).toBeNull();
      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "slack-import-finalize",
          payload: { importId: slackImport.id, reason: "cancelled" },
          idempotencyKey: `${slackImport.id}-cancelled`,
          options: JOB_RETRY_OPTIONS,
        },
      ]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("keeps cancelling when storage cleanup fails", () => {
    const storage = makeStorage(true);

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const slackImport = yield* createImport();
      const part = yield* createPart(slackImport.id, "uploaded");

      yield* cancelSlackImport(slackImport.id);

      expect(
        (yield* db.slackImportExportPart.findUniqueOrThrow({ where: { id: part.id } }))
          .objectDeletedAt,
      ).toBeNull();
      expect(
        yield* db.slackImport.findUniqueOrThrow({ where: { id: slackImport.id } }),
      ).toMatchObject({ status: "cancelled" });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("cancels a failed import so its token and workspace are released", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const slackImport = yield* createImport({ tokenEnvelope: "envelope", status: "failed" });

      yield* db.slackImport.update({
        where: { id: slackImport.id },
        data: { activeOrganizationId: REINTERSECT_ORG_ID },
      });

      expect(yield* cancelSlackImport(slackImport.id)).toStrictEqual({
        importId: slackImport.id,
      });
      expect(
        yield* db.slackImport.findUniqueOrThrow({ where: { id: slackImport.id } }),
      ).toMatchObject({ status: "cancelled", activeOrganizationId: null });
      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "slack-import-finalize",
          payload: { importId: slackImport.id, reason: "cancelled" },
          idempotencyKey: `${slackImport.id}-cancelled`,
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

      const slackImport = yield* createImport({ status: "completed" });

      expect(yield* cancelSlackImport(slackImport.id)).toStrictEqual({
        importId: slackImport.id,
      });
      expect(
        yield* db.slackImport.findUniqueOrThrow({ where: { id: slackImport.id } }),
      ).toMatchObject({ status: "completed" });
      expect(yield* jobs.getScheduledJobs).toStrictEqual([]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });
});

describe("dismissSlackImport", () => {
  it.effect("dismissing a failed import releases the workspace and revokes its token", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const slackImport = yield* createImport({ tokenEnvelope: "envelope", status: "failed" });

      yield* db.slackImport.update({
        where: { id: slackImport.id },
        data: { activeOrganizationId: REINTERSECT_ORG_ID },
      });

      expect(yield* dismissSlackImport(slackImport.id)).toStrictEqual({
        importId: slackImport.id,
      });
      expect(
        yield* db.slackImport.findUniqueOrThrow({ where: { id: slackImport.id } }),
      ).toMatchObject({ status: "failed", activeOrganizationId: null });
      expect(
        (yield* db.slackImport.findUniqueOrThrow({ where: { id: slackImport.id } })).dismissedAt,
      ).not.toBeNull();
      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "slack-import-finalize",
          payload: { importId: slackImport.id, reason: "cancelled" },
          idempotencyKey: `${slackImport.id}-cancelled`,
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
      const exit = yield* Effect.exit(dismissSlackImport(active.id));

      expect(exit).toStrictEqual(Exit.fail(new SlackImportStateError({ expected: "completed" })));

      const completed = yield* createImport({ status: "completed" });

      yield* dismissSlackImport(completed.id);

      expect(
        (yield* db.slackImport.findUniqueOrThrow({ where: { id: completed.id } })).dismissedAt,
      ).not.toBeNull();
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });
});

describe("retrySlackCircleProposal", () => {
  it.effect("schedules numbered proposal requests and stops after three", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const slackImport = yield* createImport({ tokenEnvelope: "envelope" });

      yield* db.slackImportPrivate.update({
        where: { importId: slackImport.id },
        data: { proposalRequestCount: 1 },
      });

      yield* retrySlackCircleProposal(slackImport.id);
      yield* retrySlackCircleProposal(slackImport.id);

      const exhausted = yield* Effect.exit(retrySlackCircleProposal(slackImport.id));

      expect(exhausted).toStrictEqual(
        Exit.fail(new SlackImportStateError({ expected: "proposal retries remaining" })),
      );
      expect(
        yield* db.slackImport.findUniqueOrThrow({ where: { id: slackImport.id } }),
      ).toMatchObject({ proposalStatus: "queued" });
      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "slack-import-propose-circles",
          payload: { importId: slackImport.id, request: 1 },
          idempotencyKey: `${slackImport.id}-1`,
          options: JOB_RETRY_OPTIONS,
        },
        {
          jobId: "slack-import-propose-circles",
          payload: { importId: slackImport.id, request: 2 },
          idempotencyKey: `${slackImport.id}-2`,
          options: JOB_RETRY_OPTIONS,
        },
      ]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("refuses once the circles are confirmed", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const slackImport = yield* createImport();

      yield* db.slackImport.update({
        where: { id: slackImport.id },
        data: { circlesConfirmedAt: new Date() },
      });

      const exit = yield* Effect.exit(retrySlackCircleProposal(slackImport.id));

      expect(exit).toStrictEqual(Exit.fail(new SlackImportStateError({ expected: "circles" })));
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });
});
