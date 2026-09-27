import { FileSystem, HttpApiBuilder } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { ReintersectApi, ReintersectMimeTypeSchema } from "@reintersect/api";
import { ReintersectApiUploadFailedError } from "@reintersect/api/errors";
import { CurrentReintersectApiPrincipal } from "@reintersect/api/server";
import { PrismaService } from "@reintersect/database";
import { isTransformableFile } from "@reintersect/effect/imageVariants";
import { S3Service } from "@reintersect/effect/services";
import { Clock, Duration, Effect, Match, Option, Schema } from "effect";
import { pendingTransformStatus, scheduleImageTransform } from "#imageTransforms";
import { internalError, reintersectApiErrorFields } from "#public/errors";
import { canAccessFile, fileNotFound } from "#public/files/access";
import { consumeFileBandwidth } from "#public/files/bandwidth";
import { withPendingFileUpload } from "#public/files/uploadLifecycle";
import { inspectFileSize, validateFileMimeType, validateFileName } from "#public/files/validation";

const DOWNLOAD_EXPIRY = Duration.minutes(5);

export const ReintersectFilesApiLive = HttpApiBuilder.group(ReintersectApi, "files", (handlers) =>
  handlers
    .handle(
      "upload",
      Effect.fn("reintersectApi.files.upload")(function* ({ payload }) {
        const principal = yield* CurrentReintersectApiPrincipal;
        const db = yield* PrismaService;
        const fileSystem = yield* FileSystem.FileSystem;
        const s3 = yield* S3Service;

        const name = yield* validateFileName(payload.name);
        const mimeType = yield* validateFileMimeType(payload.mimeType, payload.file.contentType);
        const size = yield* inspectFileSize(payload.file.path);
        const id = createId();
        const objectUrl = `${principal.workspaceId}/files/${id}`;

        const file = yield* fileSystem
          .readFile(payload.file.path)
          .pipe(Effect.mapError(() => internalError("The file could not be read.")));

        yield* consumeFileBandwidth({ bytes: size, operation: "upload", principal });

        return yield* withPendingFileUpload({
          acquire: db.fileUpload
            .create({
              data: {
                id,
                fileName: name,
                mimeType,
                fileSize: size,
                memberId: principal.memberId,
                bucket: "aphrodite",
                objectUrl,
                status: "Pending",
              },
            })
            .pipe(
              Effect.mapError(() => internalError("Failed to create the pending file record.")),
            ),
          markFailed: db.fileUpload
            .updateMany({ where: { id, status: "Pending" }, data: { status: "Failed" } })
            .pipe(Effect.ignore),
          use: Effect.gen(function* () {
            yield* s3
              .uploadFile({
                bucket: "aphrodite",
                contentLength: size,
                contentType: mimeType,
                file,
                key: objectUrl,
              })
              .pipe(
                Effect.catchTag("S3Error", () =>
                  Effect.fail(
                    new ReintersectApiUploadFailedError(
                      reintersectApiErrorFields("The file upload failed.", ["payload", "file"]),
                    ),
                  ),
                ),
              );

            const finalized = yield* db.fileUpload
              .updateMany({
                where: { id, memberId: principal.memberId, objectUrl, status: "Pending" },
                data: {
                  status: "Uploaded",
                  ...pendingTransformStatus({ fileName: name, mimeType }),
                },
              })
              .pipe(Effect.mapError(() => internalError("Failed to finalize the file record.")));

            yield* Effect.if(finalized.count === 1, {
              onTrue: () => Effect.void,
              onFalse: () => Effect.fail(internalError("The file record changed during upload.")),
            });

            yield* scheduleImageTransform({ _tag: "file", fileUploadId: id }).pipe(
              Effect.when(() => isTransformableFile({ fileName: name, mimeType })),
            );

            return { id, name, mimeType, size };
          }),
        });
      }),
    )
    .handle(
      "get",
      Effect.fn("reintersectApi.files.get")(function* ({ path }) {
        const principal = yield* CurrentReintersectApiPrincipal;
        const db = yield* PrismaService;
        const s3 = yield* S3Service;

        const file = yield* db.fileUpload
          .findUnique({
            where: { id: path.fileId },
            include: { member: { select: { organizationId: true } } },
          })
          .pipe(
            Effect.catchTag("PrismaConnectionError", () =>
              Effect.fail(internalError("The file could not be loaded.")),
            ),
            Effect.andThen(Option.fromNullable),
            Effect.catchTag("NoSuchElementException", () => Effect.fail(fileNotFound(path.fileId))),
          );
        const accessible = yield* canAccessFile(file, principal);

        yield* Effect.if(accessible && file.status === "Uploaded", {
          onTrue: () => Effect.void,
          onFalse: () => Effect.fail(fileNotFound(path.fileId)),
        });

        const mimeType = yield* Schema.decodeUnknown(ReintersectMimeTypeSchema)(file.mimeType).pipe(
          Effect.catchTag("ParseError", () =>
            Effect.fail(internalError("The stored file MIME type is malformed.")),
          ),
        );
        const bucket = yield* Match.value(file.bucket).pipe(
          Match.when("apollo", () => Effect.succeed("apollo" as const)),
          Match.when("aphrodite", () => Effect.succeed("aphrodite" as const)),
          Match.orElse(() => Effect.fail(internalError("The stored file bucket is malformed."))),
        );

        yield* consumeFileBandwidth({ bytes: file.fileSize, operation: "download", principal });

        const now = yield* Clock.currentTimeMillis;
        const downloadUrl = yield* s3
          .getFile({
            cdn: bucket,
            expireIn: Duration.toSeconds(DOWNLOAD_EXPIRY),
            fileName: file.fileName,
            key: file.objectUrl,
          })
          .pipe(
            Effect.catchTag("S3Error", () =>
              Effect.fail(internalError("The download URL could not be created.")),
            ),
          );

        return {
          id: file.id,
          name: file.fileName,
          mimeType,
          size: file.fileSize,
          downloadUrl,
          downloadUrlExpiresAt: new Date(now + Duration.toMillis(DOWNLOAD_EXPIRY)),
        };
      }),
    ),
);
