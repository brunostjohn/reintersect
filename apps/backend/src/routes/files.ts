import { RateLimiter } from "@effect/experimental";
import { FileSystem, HttpApiBuilder } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  GenericError,
  GetFileCause,
  NotFoundError,
  RateLimitError,
  S3Error,
  S3UploadCause,
} from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { Duration, Effect, Layer, Option } from "effect";
import { Api } from "@/api";
import { DbError } from "@/errors";
import { CurrentOrgAndMember, OrgMiddlewareLive, PaidMiddlewareLive } from "@/middleware";
import { hasAccessToFile } from "@/utils/fileUploadAccess";

const FILE_UPLOAD_RATE_LIMIT = 2 * 1024 * 1024 * 1000; // 2GB per hour
const FILE_DOWNLOAD_RATE_LIMIT = 2 * 1024 * 1024 * 1000; // 2GB per hour

export const FileApiLive = HttpApiBuilder.group(Api, "Files", (handlers) =>
  handlers
    .handle(
      "upload",
      Effect.fn("files.upload")(function* ({ payload: { file } }) {
        const { member, org } = yield* CurrentOrgAndMember;
        const { uploadFile } = yield* S3Service;
        const db = yield* PrismaService;
        const fs = yield* FileSystem.FileSystem;
        const ratelimiter = yield* RateLimiter.RateLimiter;

        const fileId = createId();
        const key = `${org.id}/files/${fileId}`;

        yield* Effect.annotateCurrentSpan({
          fileId,
          fileName: file.name,
          fileType: file.contentType,
          key,
          userId: member.userId,
          orgId: org.id,
        });

        const fileInfo = yield* fs
          .stat(file.path)
          .pipe(Effect.mapError(() => new GenericError({ message: "File not found" })));

        const fileSize = Number(fileInfo.size);

        yield* Effect.annotateCurrentSpan({ fileSize });

        yield* ratelimiter
          .consume({
            key: `files::upload::${member.id}`,
            limit: FILE_UPLOAD_RATE_LIMIT,
            window: Duration.hours(1),
            tokens: fileSize,
            onExceeded: "fail",
            algorithm: "token-bucket",
          })
          .pipe(Effect.mapError((error) => new RateLimitError({ message: error.message })));

        const fileBuffer = yield* fs
          .readFile(file.path)
          .pipe(Effect.mapError(() => new GenericError({ message: "Failed to read file" })));

        yield* db.fileUpload
          .create({
            data: {
              id: fileId,
              memberId: member.id,
              fileName: file.name,
              mimeType: file.contentType,
              fileSize: fileBuffer.byteLength,
              bucket: "aphrodite",
              objectUrl: key,
              status: "Pending",
            },
          })
          .pipe(Effect.mapError((error) => new DbError({ message: error.message })));

        yield* uploadFile({
          key,
          file: fileBuffer,
          bucket: "aphrodite",
        }).pipe(
          Effect.mapError(
            (error) =>
              new S3Error({
                cause: new S3UploadCause({ originalError: Option.fromNullable(error) }),
              }),
          ),
          Effect.tapError(() =>
            db.fileUpload
              .update({
                where: { id: fileId },
                data: { status: "Failed" },
              })
              .pipe(Effect.mapError((error) => new DbError({ message: error.message }))),
          ),
          Effect.tap(() =>
            db.fileUpload
              .update({
                where: { id: fileId },
                data: { status: "Uploaded" },
              })
              .pipe(Effect.mapError((error) => new DbError({ message: error.message }))),
          ),
        );

        return yield* Effect.succeed({ id: fileId });
      }),
    )
    .handle(
      "download",
      Effect.fn("files.download")(function* ({ path: { id } }) {
        const { member } = yield* CurrentOrgAndMember;
        const db = yield* PrismaService;
        const { getFile } = yield* S3Service;
        const ratelimiter = yield* RateLimiter.RateLimiter;

        const file = yield* db.fileUpload
          .findUnique({
            where: { id, status: "Uploaded" },
          })
          .pipe(Effect.mapError((error) => new DbError({ message: error.message })));

        if (!file) {
          return yield* Effect.fail(new NotFoundError({ message: "File not found" }));
        }

        yield* Effect.annotateCurrentSpan({
          fileId: file.id,
          fileName: file.fileName,
          fileSize: file.fileSize,
          mimeType: file.mimeType,
        });

        yield* ratelimiter
          .consume({
            key: `files::download::${member.id}`,
            limit: FILE_DOWNLOAD_RATE_LIMIT,
            window: Duration.hours(1),
            tokens: file.fileSize,
            onExceeded: "fail",
            algorithm: "token-bucket",
          })
          .pipe(Effect.mapError((error) => new RateLimitError({ message: error.message })));

        yield* hasAccessToFile({ fileId: file.id, memberId: member.id });

        const url = yield* getFile({
          key: file.objectUrl,
          cdn: "aphrodite",
          fileName: file.fileName,
        }).pipe(
          Effect.mapError(
            () => new S3Error({ cause: new GetFileCause({ message: "Failed to get file" }) }),
          ),
        );

        return yield* Effect.succeed({ url, fileName: file.fileName, mimeType: file.mimeType });
      }),
    ),
).pipe(Layer.provide(Layer.mergeAll(OrgMiddlewareLive, PaidMiddlewareLive)));
