import type { ImportWindow } from "@reintersect/chat-import";
import type { ChatImportFailureCode, ChatImportRow } from "#chatImport/types";
import { FileSystem } from "@effect/platform";
import { CHAT_IMPORT_HISTORY_WINDOW_DAYS, computeWindow } from "@reintersect/chat-import";
import { openZipArchive } from "@reintersect/chat-import/zip";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { Clock, Effect, Option, Schema, Stream } from "effect";

export const openExportPart = Effect.fn("chatImport.openExportPart")(function* (objectKey: string) {
  const fs = yield* FileSystem.FileSystem;
  const s3 = yield* S3Service;

  const directory = yield* fs.makeTempDirectoryScoped({ prefix: "chat-export-" });
  const path = `${directory}/part.zip`;

  yield* s3
    .streamObject({ bucket: "agentAttachments", key: objectKey })
    .pipe(Stream.run(fs.sink(path)));

  return yield* openZipArchive(path);
});

export const deleteExportObject = Effect.fn("chatImport.deleteExportObject")(function* (
  objectKey: string,
) {
  const s3 = yield* S3Service;

  yield* s3
    .deleteAgentAttachment(objectKey)
    .pipe(
      Effect.catchTag("S3Error", ({ cause }) =>
        Effect.logWarning("Could not delete an export part", { cause: cause._tag }),
      ),
    );
});

interface MarkPartFailedOptions {
  readonly partId: string;
  readonly code: ChatImportFailureCode;
}

export const markPartFailed = Effect.fn("chatImport.markPartFailed")(function* ({
  partId,
  code,
}: MarkPartFailedOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "slack_import.part_id": partId, "slack_import.code": code });
  yield* db.chatImportExportPart.updateMany({
    where: { id: partId, status: { notIn: ["imported", "failed"] } },
    data: { status: "failed", failureCode: code },
  });
});

const WindowDaysSchema = Schema.Literal(...CHAT_IMPORT_HISTORY_WINDOW_DAYS);

const storedWindow = ({ windowStartAt, windowEndAt, windowDays }: ChatImportRow) =>
  Option.all({
    start: Option.fromNullable(windowStartAt),
    end: Option.fromNullable(windowEndAt),
  }).pipe(
    Option.map(
      ({ start, end }): ImportWindow => ({
        startMs: start.getTime(),
        endMs: end.getTime(),
        windowDays: Option.getOrElse(
          Schema.decodeUnknownOption(WindowDaysSchema)(windowDays),
          () => 90 as const,
        ),
      }),
    ),
  );

interface FixWindowOptions {
  readonly imported: ChatImportRow;
  readonly uploadedAt: Date | null;
}

export const fixMessagesWindow = Effect.fn("chatImport.fixMessagesWindow")(function* ({
  imported,
  uploadedAt,
}: FixWindowOptions) {
  const db = yield* PrismaService;

  const importId = imported.id;
  const now = yield* Clock.currentTimeMillis;
  const newest = yield* db.chatImportExportPart.findFirst({
    where: {
      importId,
      status: { in: ["inspected", "importing", "imported"] },
      newestMessageAt: { not: null },
    },
    orderBy: { newestMessageAt: "desc" },
    select: { newestMessageAt: true },
  });
  const window = computeWindow({
    newestDate: Option.map(Option.fromNullable(newest?.newestMessageAt), (date) =>
      date.toISOString().slice(0, 10),
    ),
    fallbackMs: uploadedAt?.getTime() ?? now,
    windowDays: Option.getOrElse(
      Schema.decodeUnknownOption(WindowDaysSchema)(imported.windowDays),
      () => 90 as const,
    ),
  });

  yield* db.chatImport.updateMany({
    where: { id: importId, windowEndAt: null },
    data: { windowStartAt: new Date(window.startMs), windowEndAt: new Date(window.endMs) },
  });

  const fixed = yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } });

  return Option.getOrElse(storedWindow(fixed), () => window);
});
