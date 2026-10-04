import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Exit, Layer, Option, Ref } from "effect";
import { startFileTrickle } from "#chatImport/fileTrickle";
import {
  ChatImportScheduling,
  ChatImportSchedulingRecorder,
  ChatImportSchedulingTest,
} from "#chatImport/scheduling";
import { AddJobError } from "#exports/errors/index";

const IMPORT_ID = "chat-import-file-trickle";

const ADVANCED_AT = new Date("2026-09-24T12:00:10.000Z");

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), ChatImportSchedulingTest);

interface SeedOptions {
  readonly filesStatus: "idle" | "running";
  readonly filesNextRunAt?: Date;
}

const seed = Effect.fn("test.seedFileTrickle")(function* ({
  filesStatus,
  filesNextRunAt,
}: SeedOptions) {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      messagesStatus: "completed",
      filesStatus,
      filesNextRunAt: filesNextRunAt ?? null,
      filesTotal: 1,
      private: { create: { tokenEnvelope: "envelope" } },
    },
  });
  yield* db.chatImportFile.create({
    data: {
      importId: IMPORT_ID,
      sourceFileId: "F1",
      name: "F1.png",
      mimetype: "image/png",
      sizeBytes: 5,
      downloadUrl: "https://files.slack.test/F1",
      firstMessageId: "msg-1",
      messageAt: new Date("2026-09-01T00:00:00.000Z"),
    },
  });
});

const loadImport = Effect.flatMap(PrismaService, (db) =>
  db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } }),
);

describe("startFileTrickle", () => {
  it.effect("re-adds the first chain run when a previous start failed to schedule it", () =>
    Effect.gen(function* () {
      const scheduling = yield* ChatImportScheduling;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed({ filesStatus: "idle" });

      const failed = yield* startFileTrickle(IMPORT_ID).pipe(
        Effect.provideService(ChatImportScheduling, {
          ...scheduling,
          files: () =>
            Effect.fail(
              new AddJobError({ jobId: "chat-import-files", originalError: Option.none() }),
            ),
        }),
        Effect.exit,
      );

      expect(Exit.isFailure(failed)).toBe(true);
      expect(yield* loadImport).toMatchObject({ filesStatus: "running", filesNextRunAt: null });
      expect(yield* Ref.get(recorder)).toEqual([]);

      yield* startFileTrickle(IMPORT_ID);

      expect(yield* Ref.get(recorder)).toEqual([
        { job: "files", importId: IMPORT_ID, seq: 0, delayMs: 0 },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a chain that already advanced alone", () =>
    Effect.gen(function* () {
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed({ filesStatus: "running", filesNextRunAt: ADVANCED_AT });
      yield* startFileTrickle(IMPORT_ID);

      expect(yield* loadImport).toMatchObject({
        filesStatus: "running",
        filesNextRunAt: ADVANCED_AT,
      });
      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});
