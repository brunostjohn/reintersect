import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  GenericError,
  SlackExportPartLimitError,
  SlackExportPartTooLargeError,
  SlackExportUploadMissingError,
  SlackImportNotFoundError,
  SlackImportStateError,
} from "@reintersect/effect/errors";
import { AnalyticsService, S3Service } from "@reintersect/effect/services";
import { Clock, Duration, Effect, Option } from "effect";
import { DbError } from "#errors/index";
import { loadImportForAdmin } from "./access";
import { SLACK_IMPORT_JOB_ATTEMPTS, SLACK_IMPORT_JOB_BACKOFF } from "./jobOptions";

export const SLACK_EXPORT_PART_MAX_BYTES = 2 * 1024 * 1024 * 1024;
export const SLACK_EXPORT_PART_MAX_COUNT = 20;
export const SLACK_EXPORT_UPLOAD_TTL = Duration.minutes(60);

const UPLOADED_PART_STATUSES = [
  "uploaded",
  "inspecting",
  "inspected",
  "importing",
  "imported",
] as const;

const dbFailure = (message: string) => () => new DbError({ message });

const storageUnavailable = () =>
  new GenericError({ message: "Slack export storage is unavailable right now" });

export interface ReserveSlackExportPartOptions {
  readonly importId: string;
  readonly fileName: string;
  readonly sizeBytes: number;
  readonly partId?: string;
}

interface SignUploadOptions {
  readonly objectKey: string;
  readonly sizeBytes: number;
}

const signUpload = Effect.fn("slackImport.signExportUpload")(function* ({
  objectKey,
  sizeBytes,
}: SignUploadOptions) {
  const s3 = yield* S3Service;

  const uploadUrl = yield* s3.createSlackExportUpload({ key: objectKey, contentLength: sizeBytes });
  const now = yield* Clock.currentTimeMillis;

  return { uploadUrl, expiresAt: new Date(now + Duration.toMillis(SLACK_EXPORT_UPLOAD_TTL)) };
});

const resignReservedPart = Effect.fn("slackImport.resignExportPart")(function* ({
  importId,
  fileName,
  sizeBytes,
  partId,
}: Required<ReserveSlackExportPartOptions>) {
  const db = yield* PrismaService;

  const part = yield* db.slackImportExportPart.findFirst({ where: { id: partId, importId } }).pipe(
    Effect.mapError(dbFailure("Failed to load the Slack export part")),
    Effect.flatMap((row) =>
      Option.match(Option.fromNullable(row), {
        onNone: () => Effect.fail(new SlackImportNotFoundError()),
        onSome: Effect.succeed,
      }),
    ),
  );

  const { count } = yield* db.slackImportExportPart
    .updateMany({ where: { id: partId, status: "reserved" }, data: { fileName, sizeBytes } })
    .pipe(Effect.mapError(dbFailure("Failed to update the Slack export part")));

  if (count === 0) return yield* new SlackImportStateError({ expected: "reserved" });

  const upload = yield* signUpload({ objectKey: part.objectKey, sizeBytes }).pipe(
    Effect.catchTag("S3Error", () => Effect.fail(storageUnavailable())),
  );

  return { partId, ...upload };
});

export const reserveSlackExportPart = Effect.fn("slackImport.reserveExportPart")(function* ({
  importId,
  fileName,
  sizeBytes,
  partId: existingPartId,
}: ReserveSlackExportPartOptions) {
  const db = yield* PrismaService;

  const { paid, slackImport } = yield* loadImportForAdmin(importId);

  if (slackImport.status !== "active") {
    return yield* new SlackImportStateError({ expected: "active" });
  }

  if (slackImport.messagesStatus === "completed" || slackImport.filesStatus === "completed") {
    return yield* new SlackImportStateError({ expected: "history not finished" });
  }

  if (sizeBytes > SLACK_EXPORT_PART_MAX_BYTES) {
    return yield* new SlackExportPartTooLargeError({ maxBytes: SLACK_EXPORT_PART_MAX_BYTES });
  }

  if (existingPartId !== undefined) {
    yield* Effect.annotateCurrentSpan({
      "slack_import.id": importId,
      "slack_import.part_id": existingPartId,
      "slack_import.part_resigned": true,
    });

    return yield* resignReservedPart({ importId, fileName, sizeBytes, partId: existingPartId });
  }

  const partCount = yield* db.slackImportExportPart
    .count({ where: { importId, status: { not: "failed" } } })
    .pipe(Effect.mapError(dbFailure("Failed to count Slack export parts")));

  if (partCount >= SLACK_EXPORT_PART_MAX_COUNT) {
    return yield* new SlackExportPartLimitError({ maxParts: SLACK_EXPORT_PART_MAX_COUNT });
  }

  const partId = createId();
  const objectKey = `slack-exports/${paid.org.id}/${importId}/${partId}.zip`;

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.part_id": partId,
  });

  yield* db.slackImportExportPart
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
    .pipe(Effect.mapError(dbFailure("Failed to reserve the Slack export part")));

  const upload = yield* signUpload({ objectKey, sizeBytes }).pipe(
    Effect.catchTag("S3Error", () =>
      db.slackImportExportPart
        .delete({ where: { id: partId } })
        .pipe(Effect.ignore, Effect.andThen(Effect.fail(storageUnavailable()))),
    ),
  );

  return { partId, ...upload };
});

export const completeSlackExportPart = Effect.fn("slackImport.completeExportPart")(function* (
  partId: string,
) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;
  const analytics = yield* AnalyticsService;
  const schedule = yield* BackgroundJobs;

  yield* Effect.annotateCurrentSpan("slack_import.part_id", partId);

  const part = yield* db.slackImportExportPart.findUnique({ where: { id: partId } }).pipe(
    Effect.mapError(dbFailure("Failed to load the Slack export part")),
    Effect.flatMap((row) =>
      Option.match(Option.fromNullable(row), {
        onNone: () => Effect.fail(new SlackImportNotFoundError()),
        onSome: Effect.succeed,
      }),
    ),
  );

  const { paid, slackImport } = yield* loadImportForAdmin(part.importId);

  if (part.status !== "reserved" && part.status !== "uploaded") {
    return { partId, status: part.status };
  }

  if (slackImport.status !== "active") {
    return yield* new SlackImportStateError({ expected: "active" });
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

    const { count } = yield* db.slackImportExportPart
      .updateMany({
        where: { id: partId, status: "reserved" },
        data: { status: "uploaded", uploadedAt },
      })
      .pipe(Effect.mapError(dbFailure("Failed to record the Slack export part")));

    yield* db.slackImportExportPart
      .aggregate({
        where: { importId: part.importId, status: { in: [...UPLOADED_PART_STATUSES] } },
        _count: { _all: true },
        _sum: { sizeBytes: true },
      })
      .pipe(
        Effect.flatMap((totals) =>
          analytics.sessionFromAuth(paid).capture("slack_export_uploaded", {
            import_id: part.importId,
            parts: totals._count._all,
            bytes: totals._sum.sizeBytes ?? 0,
          }),
        ),
        Effect.catchAll((error) =>
          Effect.logWarning("Could not total the Slack export parts for analytics", {
            errorTag: error._tag,
          }),
        ),
        Effect.when(() => count > 0),
      );
  }

  yield* schedule("slack-import-export-inspect", {
    payload: { partId },
    idempotencyKey: partId,
    attempts: SLACK_IMPORT_JOB_ATTEMPTS,
    backoff: SLACK_IMPORT_JOB_BACKOFF,
  }).pipe(
    Effect.mapError(
      () => new GenericError({ message: "The Slack export could not be scheduled for import" }),
    ),
  );

  return { partId, status: "uploaded" as const };
});
