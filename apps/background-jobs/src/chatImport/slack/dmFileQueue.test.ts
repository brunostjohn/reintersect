import type { ArchiveMessageFile } from "@reintersect/chat-import";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, HashMap } from "effect";
import { queueDirectMessageFiles } from "#chatImport/slack/dmFileQueue";

const IMPORT_ID = "chat-import-dm-files";

const SENT_AT = new Date(Date.UTC(2026, 8, 10, 9, 1));

const testLayer = createAllDbsLayer({ seed: true });

interface FileRefOptions {
  readonly sourceFileId: string;
  readonly messageId: string;
  readonly isExternal?: boolean;
}

const fileRef = ({ sourceFileId, messageId, isExternal = false }: FileRefOptions) =>
  ({
    sourceFileId,
    position: 0,
    name: `${sourceFileId}.pdf`,
    mimetype: "application/pdf",
    filetype: "pdf",
    sizeBytes: 2048,
    mode: isExternal ? "external" : "hosted",
    isExternal,
    downloadUrl: `https://files.slack.test/${sourceFileId}`,
    permalink: `https://acme.slack.com/files/${sourceFileId}`,
    messageId,
    messageAt: SENT_AT,
  }) satisfies ArchiveMessageFile;

const FILES = [
  fileRef({ sourceFileId: "F1", messageId: "draft_a" }),
  fileRef({ sourceFileId: "F2", messageId: "draft_a", isExternal: true }),
  fileRef({ sourceFileId: "F1", messageId: "draft_b" }),
  fileRef({ sourceFileId: "F3", messageId: "draft_unstaged" }),
];

const ROW_IDS = HashMap.make(["draft_a", "sdm_a"], ["draft_b", "sdm_b"]);

const seed = Effect.flatMap(PrismaService, (db) =>
  db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      status: "active",
    },
  }),
);

const counters = Effect.flatMap(PrismaService, (db) =>
  db.chatImport.findUniqueOrThrow({
    where: { id: IMPORT_ID },
    select: { filesTotal: true, filesSkipped: true },
  }),
);

describe("queueDirectMessageFiles", () => {
  it.effect("queues a staged direct message's files against its row, once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;

      expect(
        yield* queueDirectMessageFiles({
          importId: IMPORT_ID,
          files: FILES,
          rowIdsByDraftId: ROW_IDS,
        }),
      ).toBe(2);
      expect(
        yield* db.chatImportFile.findMany({
          where: { importId: IMPORT_ID },
          orderBy: { sourceFileId: "asc" },
          select: {
            sourceFileId: true,
            firstMessageId: true,
            messageAt: true,
            priority: true,
            status: true,
            skipReason: true,
          },
        }),
      ).toEqual([
        {
          sourceFileId: "F1",
          firstMessageId: "sdm_a",
          messageAt: SENT_AT,
          priority: 1,
          status: "pending",
          skipReason: null,
        },
        {
          sourceFileId: "F2",
          firstMessageId: "sdm_a",
          messageAt: SENT_AT,
          priority: 1,
          status: "skipped",
          skipReason: "external",
        },
      ]);
      expect(yield* counters).toEqual({ filesTotal: 2, filesSkipped: 1 });

      expect(
        yield* queueDirectMessageFiles({
          importId: IMPORT_ID,
          files: FILES,
          rowIdsByDraftId: ROW_IDS,
        }),
      ).toBe(0);
      expect(yield* counters).toEqual({ filesTotal: 2, filesSkipped: 1 });
    }).pipe(Effect.provide(testLayer)),
  );
});
