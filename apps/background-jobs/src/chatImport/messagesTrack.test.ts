import type { ChatImportFailureCode } from "#chatImport/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { completeMessagesIfDone } from "#chatImport/messagesTrack";
import { ChatImportSchedulingTest } from "#chatImport/scheduling";

const IMPORT_ID = "chat-import-messages-track";

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), ChatImportSchedulingTest);

const seedFailedParts = Effect.fn("test.seedFailedParts")(function* (
  codes: ReadonlyArray<ChatImportFailureCode | null>,
) {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "discord",
      source: "export",
      messagesStatus: "queued",
      exportParts: {
        create: Array.map(codes, (failureCode, index) => ({
          objectKey: `parts/${index}.zip`,
          fileName: `${index}.zip`,
          sizeBytes: 1,
          status: "failed" as const,
          failureCode,
        })),
      },
    },
  });
});

const loadImport = Effect.flatMap(PrismaService, (db) =>
  db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } }),
);

describe("completeMessagesIfDone for exports", () => {
  it.effect("fails the import with the failure every part shares", () =>
    Effect.gen(function* () {
      yield* seedFailedParts(["exportTooLarge", "exportTooLarge"]);
      yield* completeMessagesIfDone(IMPORT_ID);

      expect(yield* loadImport).toMatchObject({
        status: "failed",
        failedStage: "export",
        failureCode: "exportTooLarge",
        messagesStatus: "failed",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("falls back to an invalid export when the parts failed differently", () =>
    Effect.gen(function* () {
      yield* seedFailedParts(["exportTooLarge", "exportWorkspaceMismatch"]);
      yield* completeMessagesIfDone(IMPORT_ID);

      expect(yield* loadImport).toMatchObject({ status: "failed", failureCode: "exportInvalid" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("falls back to an invalid export when a part has no recorded failure", () =>
    Effect.gen(function* () {
      yield* seedFailedParts([null]);
      yield* completeMessagesIfDone(IMPORT_ID);

      expect(yield* loadImport).toMatchObject({ status: "failed", failureCode: "exportInvalid" });
    }).pipe(Effect.provide(testLayer)),
  );
});
