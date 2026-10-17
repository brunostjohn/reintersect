import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import {
  ChatImportStateError,
  MissingObjectCause,
  S3Error,
  SlackExportPartLimitError,
  SlackExportPartTooLargeError,
  SlackExportUploadMissingError,
} from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { createTestPgliteLayer, createTestPrismaLayerUsingPglite } from "@reintersect/zero/test";
import { Effect, Exit, Layer, TestClock } from "effect";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import {
  CHAT_IMPORT_EXPORT_PART_MAX_BYTES,
  CHAT_IMPORT_EXPORT_PART_MAX_COUNT,
  completeChatImportExportPart,
  reserveChatImportExportPart,
} from "./exportParts";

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

const makeStorage = () => {
  const objects = new Map<string, number>();

  const layer = Layer.succeed(S3Service, {
    createSlackExportUpload: ({ key }: { key: string }) =>
      Effect.succeed(`https://uploads.example.test/${key}?signed`),
    headObject: ({ key }: { key: string }) => {
      const size = objects.get(key);

      return size === undefined
        ? Effect.fail(new S3Error({ cause: new MissingObjectCause({ message: "missing" }) }))
        : Effect.succeed({ contentLength: size, etag: "etag" });
    },
  } as unknown as S3Service);

  return { objects, layer };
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

const createImport = Effect.flatMap(PrismaService, (db) =>
  db.chatImport.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      provider: "slack",
      source: "export",
    },
  }),
);

describe("reserveChatImportExportPart", () => {
  it.effect("reserves a part on the agent attachment bucket for sixty minutes", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(Date.parse("2026-09-24T12:00:00.000Z"));

      const chatImport = yield* createImport;
      const reserved = yield* reserveChatImportExportPart({
        importId: chatImport.id,
        fileName: "Acme Slack export.zip",
        sizeBytes: 1024,
      });

      const objectKey = `slack-exports/${REINTERSECT_ORG_ID}/${chatImport.id}/${reserved.partId}.zip`;

      expect(reserved).toStrictEqual({
        partId: reserved.partId,
        uploadUrl: `https://uploads.example.test/${objectKey}?signed`,
        expiresAt: new Date("2026-09-24T13:00:00.000Z"),
      });
      expect(
        yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: reserved.partId } }),
      ).toMatchObject({
        importId: chatImport.id,
        uploadedByMemberId: AUSTIN_MEMBER_ID,
        objectKey,
        fileName: "Acme Slack export.zip",
        sizeBytes: 1024,
        status: "reserved",
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("rejects parts over two gibibytes and more than twenty parts", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* createImport;

      const tooLarge = yield* Effect.exit(
        reserveChatImportExportPart({
          importId: chatImport.id,
          fileName: "huge.zip",
          sizeBytes: CHAT_IMPORT_EXPORT_PART_MAX_BYTES + 1,
        }),
      );

      expect(tooLarge).toStrictEqual(
        Exit.fail(
          new SlackExportPartTooLargeError({ maxBytes: CHAT_IMPORT_EXPORT_PART_MAX_BYTES }),
        ),
      );

      yield* db.chatImportExportPart.createMany({
        data: Array.from({ length: CHAT_IMPORT_EXPORT_PART_MAX_COUNT }, (_, index) => ({
          importId: chatImport.id,
          objectKey: `slack-exports/test/${index}.zip`,
          fileName: `${index}.zip`,
          sizeBytes: 1,
        })),
      });

      const overLimit = yield* Effect.exit(
        reserveChatImportExportPart({
          importId: chatImport.id,
          fileName: "one-more.zip",
          sizeBytes: 1,
        }),
      );

      expect(overLimit).toStrictEqual(
        Exit.fail(new SlackExportPartLimitError({ maxParts: CHAT_IMPORT_EXPORT_PART_MAX_COUNT })),
      );
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });
  it.effect("refuses new and re-signed parts once the history has been imported", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* createImport;
      const reserved = yield* reserveChatImportExportPart({
        importId: chatImport.id,
        fileName: "first.zip",
        sizeBytes: 1,
      });

      yield* db.chatImport.update({
        where: { id: chatImport.id },
        data: { messagesStatus: "completed" },
      });

      const fresh = yield* Effect.exit(
        reserveChatImportExportPart({
          importId: chatImport.id,
          fileName: "late.zip",
          sizeBytes: 1,
        }),
      );
      const resigned = yield* Effect.exit(
        reserveChatImportExportPart({
          importId: chatImport.id,
          fileName: "first.zip",
          sizeBytes: 1,
          partId: reserved.partId,
        }),
      );

      yield* db.chatImport.update({
        where: { id: chatImport.id },
        data: { messagesStatus: "running", filesStatus: "completed" },
      });

      const afterFiles = yield* Effect.exit(
        reserveChatImportExportPart({
          importId: chatImport.id,
          fileName: "late.zip",
          sizeBytes: 1,
        }),
      );
      const notFinished = Exit.fail(new ChatImportStateError({ expected: "history not finished" }));

      expect(fresh).toStrictEqual(notFinished);
      expect(resigned).toStrictEqual(notFinished);
      expect(afterFiles).toStrictEqual(notFinished);
      expect(yield* db.chatImportExportPart.count({ where: { importId: chatImport.id } })).toBe(1);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });
});

describe("completeChatImportExportPart", () => {
  it.effect("refuses a part whose object is missing or has the wrong size", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;

      const chatImport = yield* createImport;
      const { partId } = yield* reserveChatImportExportPart({
        importId: chatImport.id,
        fileName: "export.zip",
        sizeBytes: 2048,
      });

      const missing = yield* Effect.exit(completeChatImportExportPart(partId));

      expect(missing).toStrictEqual(Exit.fail(new SlackExportUploadMissingError()));

      storage.objects.set(`slack-exports/${REINTERSECT_ORG_ID}/${chatImport.id}/${partId}.zip`, 10);

      const truncated = yield* Effect.exit(completeChatImportExportPart(partId));

      expect(truncated).toStrictEqual(Exit.fail(new SlackExportUploadMissingError()));
      expect(yield* jobs.getScheduledJobs).toStrictEqual([]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("marks the part uploaded, captures the totals once and schedules inspection", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;
      const posthog = yield* PosthogTest;

      const chatImport = yield* createImport;
      const { partId } = yield* reserveChatImportExportPart({
        importId: chatImport.id,
        fileName: "export.zip",
        sizeBytes: 2048,
      });

      storage.objects.set(
        `slack-exports/${REINTERSECT_ORG_ID}/${chatImport.id}/${partId}.zip`,
        2048,
      );

      expect(yield* completeChatImportExportPart(partId)).toStrictEqual({
        partId,
        status: "uploaded",
      });
      expect(yield* completeChatImportExportPart(partId)).toStrictEqual({
        partId,
        status: "uploaded",
      });

      const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: partId } });

      expect(part.status).toBe("uploaded");
      expect(part.uploadedAt).not.toBeNull();

      const uploaded = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_export_uploaded",
      );

      expect(uploaded).toHaveLength(1);
      expect(uploaded[0]?.properties).toMatchObject({
        import_id: chatImport.id,
        provider: "slack",
        parts: 1,
        bytes: 2048,
      });
      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "chat-import-export-inspect",
          payload: { partId },
          idempotencyKey: partId,
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
          },
        },
        {
          jobId: "chat-import-export-inspect",
          payload: { partId },
          idempotencyKey: partId,
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
          },
        },
      ]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("keeps the upload when analytics delivery fails", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.failCaptures;

      const chatImport = yield* createImport;
      const { partId } = yield* reserveChatImportExportPart({
        importId: chatImport.id,
        fileName: "export.zip",
        sizeBytes: 64,
      });

      storage.objects.set(`slack-exports/${REINTERSECT_ORG_ID}/${chatImport.id}/${partId}.zip`, 64);

      expect(yield* completeChatImportExportPart(partId)).toStrictEqual({
        partId,
        status: "uploaded",
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });
});
