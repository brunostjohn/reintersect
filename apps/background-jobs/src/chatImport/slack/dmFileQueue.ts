import type { ArchiveMessageFile } from "@reintersect/chat-import";
import { PrismaService } from "@reintersect/database";
import { skipReasonFor } from "@reintersect/slack-export";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { CHAT_IMPORT_FILE_MAX_BYTES } from "#chatImport/constants";

const queuedFile = (importId: string, file: ArchiveMessageFile) => {
  const skipReason = Option.getOrNull(
    skipReasonFor(file, { maxBytes: CHAT_IMPORT_FILE_MAX_BYTES }),
  );

  return {
    importId,
    sourceFileId: file.sourceFileId,
    name: file.name,
    mimetype: file.mimetype,
    filetype: file.filetype,
    sizeBytes: file.sizeBytes,
    mode: file.mode,
    isExternal: file.isExternal,
    downloadUrl: file.downloadUrl,
    permalink: file.permalink,
    firstMessageId: file.messageId,
    messageAt: file.messageAt,
    priority: 1,
    status: skipReason === null ? ("pending" as const) : ("skipped" as const),
    skipReason,
  };
};

export interface QueueDirectMessageFilesOptions {
  readonly importId: string;
  readonly files: ReadonlyArray<ArchiveMessageFile>;
  readonly rowIdsByDraftId: HashMap.HashMap<string, string>;
}

export const queueDirectMessageFiles = Effect.fn("chatImport.queueDirectMessageFiles")(function* ({
  importId,
  files,
  rowIdsByDraftId,
}: QueueDirectMessageFilesOptions) {
  const db = yield* PrismaService;

  const queued = pipe(
    Array.filterMap(files, (file) =>
      Option.map(HashMap.get(rowIdsByDraftId, file.messageId), (messageId) => ({
        ...file,
        messageId,
      })),
    ),
    Array.dedupeWith((left, right) => left.sourceFileId === right.sourceFileId),
    Array.map((file) => queuedFile(importId, file)),
  );

  if (!Array.isNonEmptyReadonlyArray(queued)) return 0;

  const created = yield* db.$transaction(
    Effect.gen(function* () {
      const rows = yield* db.chatImportFile.createManyAndReturn({
        data: queued,
        skipDuplicates: true,
        select: { status: true },
      });

      yield* db.chatImport
        .updateMany({
          where: { id: importId },
          data: {
            filesTotal: { increment: rows.length },
            filesSkipped: {
              increment: Array.filter(rows, ({ status }) => status === "skipped").length,
            },
          },
        })
        .pipe(Effect.when(() => rows.length > 0));

      return rows;
    }),
  );

  return created.length;
});
