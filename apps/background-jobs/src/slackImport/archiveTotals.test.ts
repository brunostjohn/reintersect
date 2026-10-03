import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_TEAM_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { reconcileImportTotals } from "#slackImport/archiveTotals";

const IMPORT_ID = "slack-import-totals";

const BASE_SECONDS = 1_785_578_400;

const KINDS = [
  "threadParent",
  "threadReply",
  "threadReply",
  "broadcast",
  "threadParent",
  "threadReply",
  "message",
  "message",
] as const;

const FILE_STATUSES = ["pending", "skipped", "uploaded"] as const;

const testLayer = createAllDbsLayer({ seed: true });

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.slackImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      source: "export",
      messagesImported: 5,
      threadsImported: 1,
      repliesImported: 2,
      filesTotal: 2,
      filesSkipped: 0,
    },
  });
  yield* db.slackArchiveMessage.createMany({
    data: Array.map(KINDS, (kind, index) => ({
      id: `sam_totals_${index}`,
      organizationId: REINTERSECT_ORG_ID,
      importId: IMPORT_ID,
      teamId: BRUNO_TEAM_ID,
      slackChannelId: "C_TOTALS",
      slackChannelName: "totals",
      ts: `${BASE_SECONDS + index}.000100`,
      kind,
      plainText: `Message ${index}`,
      createdAt: new Date((BASE_SECONDS + index) * 1000),
    })),
  });
  yield* db.slackImportFile.createMany({
    data: Array.map(FILE_STATUSES, (status, index) => ({
      importId: IMPORT_ID,
      slackFileId: `F_TOTALS_${index}`,
      name: `file-${index}.txt`,
      mimetype: "text/plain",
      sizeBytes: 10,
      firstMessageId: "sam_totals_0",
      messageAt: new Date(BASE_SECONDS * 1000),
      status,
      skipReason: status === "skipped" ? ("tooLarge" as const) : null,
    })),
  });
});

const counters = Effect.flatMap(PrismaService, (db) =>
  db.slackImport.findUniqueOrThrow({
    where: { id: IMPORT_ID },
    select: {
      messagesImported: true,
      threadsImported: true,
      repliesImported: true,
      filesTotal: true,
      filesSkipped: true,
    },
  }),
);

describe("reconcileImportTotals", () => {
  it.effect("replaces counters that missed an increment with the stored totals, idempotently", () =>
    Effect.gen(function* () {
      yield* seed;

      const first = yield* reconcileImportTotals(IMPORT_ID);
      const second = yield* reconcileImportTotals(IMPORT_ID);

      expect(first).toEqual(
        Option.some({ messages: 8, threads: 2, replies: 4, files: 3, skippedFiles: 1 }),
      );
      expect(second).toEqual(first);
      expect(yield* counters).toEqual({
        messagesImported: 8,
        threadsImported: 2,
        repliesImported: 4,
        filesTotal: 3,
        filesSkipped: 1,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("returns nothing for an import that no longer exists", () =>
    Effect.gen(function* () {
      expect(yield* reconcileImportTotals("slack-import-missing")).toEqual(Option.none());
    }).pipe(Effect.provide(testLayer)),
  );
});
