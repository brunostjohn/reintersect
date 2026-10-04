import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  ChatImportNotFoundError,
  ChatImportStateError,
  GenericError,
  SlackExportPartLimitError,
  SlackExportPartTooLargeError,
  SlackExportUploadMissingError,
} from "@reintersect/effect/errors";
import { AnalyticsService, S3Service } from "@reintersect/effect/services";
import { Clock, Duration, Effect, Option } from "effect";
import { DbError } from "#errors/index";
import { loadImportForAdmin } from "./access";
import { CHAT_IMPORT_JOB_ATTEMPTS, CHAT_IMPORT_JOB_BACKOFF } from "./jobOptions";

export const CHAT_IMPORT_EXPORT_PART_MAX_BYTES = 2 * 1024 * 1024 * 1024;
export const CHAT_IMPORT_EXPORT_PART_MAX_COUNT = 20;
export const CHAT_IMPORT_EXPORT_UPLOAD_TTL = Duration.minutes(60);

const UPLOADED_PART_STATUSES = [
  "uploaded",
  "inspecting",
  "inspected",
  "importing",
  "imported",
] as const;

const dbFailure = (message: string) => () => new DbError({ message });

const storageUnavailable = () =>
  new GenericError({ message: "Export storage is unavailable right now" });

export interface ReserveChatImportExportPartOptions {
  readonly importId: string;
  readonly fileName: string;
  readonly sizeBytes: number;
  readonly partId?: string;
}

interface SignUploadOptions {
  readonly objectKey: string;
  readonly sizeBytes: number;
}

const signUpload = Effect.fn("chatImport.signExportUpload")(function* ({
  objectKey,
  sizeBytes,
}: SignUploadOptions) {
  const s3 = yield* S3Service;

  const uploadUrl = yield* s3.createSlackExportUpload({ key: objectKey, contentLength: sizeBytes });
  const now = yield* Clock.currentTimeMillis;

  return { uploadUrl, expiresAt: new Date(now + Duration.toMillis(CHAT_IMPORT_EXPORT_UPLOAD_TTL)) };
});

const resignReservedPart = Effect.fn("chatImport.resignExportPart")(function* ({
  importId,
  fileName,
  sizeBytes,
  partId,
}: Required<ReserveChatImportExportPartOptions>) {
  const db = yield* PrismaService;

  const part = yield* db.chatImportExportPart.findFirst({ where: { id: partId, importId } }).pipe(
    Effect.mapError(dbFailure("Failed to load the export part")),
    Effect.flatMap((row) =>
      Option.match(Option.fromNullable(row), {
        onNone: () => Effect.fail(new ChatImportNotFoundError()),
        onSome: Effect.succeed,
      }),
    ),
  );

  const { count } = yield* db.chatImportExportPart
    .updateMany({ where: { id: partId, status: "reserved" }, data: { fileName, sizeBytes } })
    .pipe(Effect.mapError(dbFailure("Failed to update the export part")));

  if (count === 0) return yield* new ChatImportStateError({ expected: "reserved" });

  const upload = yield* signUpload({ objectKey: part.objectKey, sizeBytes }).pipe(
    Effect.catchTag("S3Error", () => Effect.fail(storageUnavailable())),
  );

  return { partId, ...upload };
});

export const reserveChatImportExportPart = Effect.fn("chatImport.reserveExportPart")(function* ({
  importId,
  fileName,
  sizeBytes,
  partId: existingPartId,
}: ReserveChatImportExportPartOptions) {
  const db = yield* PrismaService;

  const { paid, chatImport } = yield* loadImportForAdmin(importId);

  if (chatImport.status !== "active") {
    return yield* new ChatImportStateError({ expected: "active" });
  }

  if (chatImport.messagesStatus === "completed" || chatImport.filesStatus === "completed") {
    return yield* new ChatImportStateError({ expected: "history not finished" });
  }

  if (sizeBytes > CHAT_IMPORT_EXPORT_PART_MAX_BYTES) {
    return yield* new SlackExportPartTooLargeError({ maxBytes: CHAT_IMPORT_EXPORT_PART_MAX_BYTES });
  }

  if (existingPartId !== undefined) {
    yield* Effect.annotateCurrentSpan({
      "slack_import.id": importId,
      "slack_import.part_id": existingPartId,
      "slack_import.part_resigned": true,
    });

    return yield* resignReservedPart({ importId, fileName, sizeBytes, partId: existingPartId });
  }

  const partCount = yield* db.chatImportExportPart
    .count({ where: { importId, status: { not: "failed" } } })
    .pipe(Effect.mapError(dbFailure("Failed to count the export parts")));

  if (partCount >= CHAT_IMPORT_EXPORT_PART_MAX_COUNT) {
    return yield* new SlackExportPartLimitError({ maxParts: CHAT_IMPORT_EXPORT_PART_MAX_COUNT });
  }

  const partId = createId();
  const objectKey = `slack-exports/${paid.org.id}/${importId}/${partId}.zip`;

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.part_id": partId,
  });

  yield* db.chatImportExportPart
    .create({
      data: {
        id: partId,
        importId,
        uploadedByMemberId: paid.member.id,
        objectKey,
        fileName,
        sizeBytes,
        status: "reserved",
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to reserve the export part")));

  const upload = yield* signUpload({ objectKey, sizeBytes }).pipe(
    Effect.catchTag("S3Error", () =>
      db.chatImportExportPart
        .delete({ where: { id: partId } })
        .pipe(Effect.ignore, Effect.andThen(Effect.fail(storageUnavailable()))),
    ),
  );

  return { partId, ...upload };
});

export const completeChatImportExportPart = Effect.fn("chatImport.completeExportPart")(function* (
  partId: string,
) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;
  const analytics = yield* AnalyticsService;
  const schedule = yield* BackgroundJobs;

  yield* Effect.annotateCurrentSpan("slack_import.part_id", partId);

  const part = yield* db.chatImportExportPart.findUnique({ where: { id: partId } }).pipe(
    Effect.mapError(dbFailure("Failed to load the export part")),
    Effect.flatMap((row) =>
      Option.match(Option.fromNullable(row), {
        onNone: () => Effect.fail(new ChatImportNotFoundError()),
        onSome: Effect.succeed,
      }),
    ),
  );

  const { paid, chatImport } = yield* loadImportForAdmin(part.importId);

  if (part.status !== "reserved" && part.status !== "uploaded") {
    return { partId, status: part.status };
  }

  if (chatImport.status !== "active") {
    return yield* new ChatImportStateError({ expected: "active" });
  }

  if (part.status === "reserved") {
    const head = yield* s3
      .headObject({ bucket: "agentAttachments", key: part.objectKey })
      .pipe(
        Effect.catchTag("S3Error", (error) =>
          Effect.fail(
            error.cause._tag === "MissingObjectCause"
              ? new SlackExportUploadMissingError()
              : storageUnavailable(),
          ),
        ),
      );

    if (head.contentLength !== part.sizeBytes) return yield* new SlackExportUploadMissingError();

    const uploadedAt = new Date(yield* Clock.currentTimeMillis);

    const { count } = yield* db.chatImportExportPart
      .updateMany({
        where: { id: partId, status: "reserved" },
        data: { status: "uploaded", uploadedAt },
      })
      .pipe(Effect.mapError(dbFailure("Failed to record the export part")));

    yield* db.chatImportExportPart
      .aggregate({
        where: { importId: part.importId, status: { in: [...UPLOADED_PART_STATUSES] } },
        _count: { _all: true },
        _sum: { sizeBytes: true },
      })
      .pipe(
        Effect.flatMap((totals) =>
          analytics.sessionFromAuth(paid).capture("import_export_uploaded", {
            import_id: part.importId,
            provider: chatImport.provider,
            parts: totals._count._all,
            bytes: totals._sum.sizeBytes ?? 0,
          }),
        ),
        Effect.catchAll((error) =>
          Effect.logWarning("Could not total the export parts for analytics", {
            errorTag: error._tag,
          }),
        ),
        Effect.when(() => count > 0),
      );
  }

  yield* schedule("chat-import-export-inspect", {
    payload: { partId },
    idempotencyKey: partId,
    attempts: CHAT_IMPORT_JOB_ATTEMPTS,
    backoff: CHAT_IMPORT_JOB_BACKOFF,
  }).pipe(
    Effect.mapError(
      () => new GenericError({ message: "The export could not be scheduled for import" }),
    ),
  );

  return { partId, status: "uploaded" as const };
});
