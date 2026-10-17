import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { S3DeleteCause, S3Error } from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { createTestPgliteLayer, createTestPrismaLayerUsingPglite } from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { updateChatImportRetention } from "./retention";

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
    storage,
    AnalyticsTestLayer,
  );

const createImport = (status: "active" | "completed" | "cancelled" | "failed" = "completed") =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatImport.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        activeOrganizationId: status === "active" ? REINTERSECT_ORG_ID : null,
        provider: "slack",
        source: "export",
        status,
      },
    }),
  );

const createPart = (importId: string, status: "inspected" | "imported" | "failed") =>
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

const loadPart = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatImportExportPart.findUniqueOrThrow({ where: { id } }),
  );

const retentionEvents = Effect.flatMap(PosthogTest, (posthog) =>
  Effect.map(posthog.getCapturedEvents, (events) =>
    events.filter(({ event }) => event === "import_export_retention_changed"),
  ),
);

describe("updateChatImportRetention", () => {
  it.effect("deletes every stored part of a finished import", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* createImport();
      const inspected = yield* createPart(chatImport.id, "inspected");
      const imported = yield* createPart(chatImport.id, "imported");

      expect(
        yield* updateChatImportRetention({ importId: chatImport.id, keepExport: false }),
      ).toStrictEqual({ importId: chatImport.id });
      yield* updateChatImportRetention({ importId: chatImport.id, keepExport: false });

      expect(
        (yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } })).keepExport,
      ).toBe(false);
      expect(storage.deleted).toStrictEqual([inspected.objectKey, imported.objectKey]);
      expect((yield* loadPart(inspected.id)).objectDeletedAt).not.toBeNull();
      expect((yield* loadPart(imported.id)).objectDeletedAt).not.toBeNull();

      const events = yield* retentionEvents;

      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        import_id: chatImport.id,
        provider: "slack",
        keep_export: false,
        parts_deleted: 2,
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("keeps the parts an active import is still reading", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const chatImport = yield* createImport("active");
      const inspected = yield* createPart(chatImport.id, "inspected");
      const imported = yield* createPart(chatImport.id, "imported");
      const failed = yield* createPart(chatImport.id, "failed");

      yield* updateChatImportRetention({ importId: chatImport.id, keepExport: false });

      expect(storage.deleted).toStrictEqual([imported.objectKey, failed.objectKey]);
      expect((yield* loadPart(inspected.id)).objectDeletedAt).toBeNull();
      expect((yield* loadPart(failed.id)).objectDeletedAt).not.toBeNull();
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("deletes what a cancelled or failed import still stores", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const cancelled = yield* createImport("cancelled");
      const failed = yield* createImport("failed");
      const cancelledPart = yield* createPart(cancelled.id, "inspected");
      const failedPart = yield* createPart(failed.id, "failed");

      yield* updateChatImportRetention({ importId: cancelled.id, keepExport: false });
      yield* updateChatImportRetention({ importId: failed.id, keepExport: false });

      expect(storage.deleted).toStrictEqual([cancelledPart.objectKey, failedPart.objectKey]);
      expect((yield* loadPart(cancelledPart.id)).objectDeletedAt).not.toBeNull();
      expect((yield* loadPart(failedPart.id)).objectDeletedAt).not.toBeNull();
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("only flips the flag when the export is kept again", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* createImport("active");
      const imported = yield* createPart(chatImport.id, "imported");

      yield* db.chatImport.update({ where: { id: chatImport.id }, data: { keepExport: false } });
      yield* updateChatImportRetention({ importId: chatImport.id, keepExport: true });

      expect(
        (yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } })).keepExport,
      ).toBe(true);
      expect(storage.deleted).toStrictEqual([]);
      expect((yield* loadPart(imported.id)).objectDeletedAt).toBeNull();
      expect((yield* retentionEvents)[0]?.properties).toMatchObject({
        import_id: chatImport.id,
        keep_export: true,
        parts_deleted: 0,
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("keeps the setting when storage cleanup fails", () => {
    const storage = makeStorage(true);

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* createImport();
      const imported = yield* createPart(chatImport.id, "imported");

      yield* updateChatImportRetention({ importId: chatImport.id, keepExport: false });

      expect(
        (yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } })).keepExport,
      ).toBe(false);
      expect((yield* loadPart(imported.id)).objectDeletedAt).toBeNull();
      expect((yield* retentionEvents)[0]?.properties).toMatchObject({ parts_deleted: 0 });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });

  it.effect("deletes the export when analytics delivery fails", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.failCaptures;

      const chatImport = yield* createImport();
      const imported = yield* createPart(chatImport.id, "imported");

      expect(
        yield* updateChatImportRetention({ importId: chatImport.id, keepExport: false }),
      ).toStrictEqual({ importId: chatImport.id });
      expect((yield* loadPart(imported.id)).objectDeletedAt).not.toBeNull();
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });
});

describe("updateChatImportRetention for a Discord archive import", () => {
  it.effect("keeps the uploaded parts until the files track has read their media", () => {
    const storage = makeStorage();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* createImport("active");
      const imported = yield* createPart(chatImport.id, "imported");

      yield* db.chatImport.update({
        where: { id: chatImport.id },
        data: { provider: "discord", filesStatus: "running" },
      });

      yield* updateChatImportRetention({ importId: chatImport.id, keepExport: false });

      expect(
        (yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } })).keepExport,
      ).toBe(false);
      expect(storage.deleted).toStrictEqual([]);
      expect((yield* loadPart(imported.id)).objectDeletedAt).toBeNull();

      yield* db.chatImport.update({
        where: { id: chatImport.id },
        data: { filesStatus: "completed" },
      });
      yield* updateChatImportRetention({ importId: chatImport.id, keepExport: false });

      expect(storage.deleted).toStrictEqual([imported.objectKey]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(storage.layer)));
  });
});
