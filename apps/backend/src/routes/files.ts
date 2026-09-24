import { RateLimiter } from "@effect/experimental";
import { FileSystem, HttpApiBuilder } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { GenericError, RateLimitError } from "@reintersect/effect/errors";
import { isRasterImageMimeType } from "@reintersect/effect/imageVariants";
import { AnalyticsService, S3Service } from "@reintersect/effect/services";
import { Duration, Effect, Layer, Option } from "effect";
import { Api } from "#api";
import { DbError } from "#errors/index";
import { pendingTransformStatus, scheduleImageTransform } from "#imageTransforms";
import {
  AuthMiddlewareLive,
  CurrentOrgAndMember,
  CurrentPaid,
  CurrentSessionAndUser,
  OrgMiddlewareLive,
  PaidMiddlewareLive,
} from "#middleware/index";
import {
  createDownloadShareId,
  DOWNLOAD_URL_EXPIRY,
  resolveDownloadLink,
  storeDownloadLink,
} from "#utils/downloadLinks";
import { FILE_BANDWIDTH_LIMIT, fileBandwidthKey } from "#utils/fileBandwidth";
import { prepareFileDownload } from "#utils/fileDownload";
import { jpegDownloadRung } from "#utils/imageDownload";

export const FileApiLive = HttpApiBuilder.group(Api, "Files", (handlers) =>
  handlers
    .handle(
      "upload",
      Effect.fn("files.upload")(function* ({ payload: { file } }) {
        const { member, org, user } = yield* CurrentPaid;
        const { uploadFile } = yield* S3Service;
        const db = yield* PrismaService;
        const fs = yield* FileSystem.FileSystem;
        const ratelimiter = yield* RateLimiter.RateLimiter;
        const analytics = yield* AnalyticsService;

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
            key: fileBandwidthKey("upload", member.id),
            limit: FILE_BANDWIDTH_LIMIT,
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
          ...(isRasterImageMimeType(file.contentType) && { contentType: file.contentType }),
        }).pipe(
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
                data: { status: "Uploaded", ...pendingTransformStatus(file.contentType) },
              })
              .pipe(Effect.mapError((error) => new DbError({ message: error.message }))),
          ),
        );

        yield* scheduleImageTransform({ _tag: "file", fileUploadId: fileId }).pipe(
          Effect.when(() => isRasterImageMimeType(file.contentType)),
        );

        yield* analytics.sessionFromAuth({ user, member, org }).capture("file_uploaded", {
          file_id: fileId,
          content_type: file.contentType,
          byte_size: fileBuffer.byteLength,
        });

        return yield* Effect.succeed({ id: fileId });
      }),
    )
    .handle(
      "download",
      Effect.fn("files.download")(function* ({ path: { id }, urlParams: { variant } }) {
        const { member, org, user } = yield* CurrentOrgAndMember;
        const { getFile } = yield* S3Service;
        const analytics = yield* AnalyticsService;

        const file = yield* prepareFileDownload({ fileId: id, memberId: member.id });

        const target = Option.match(
          jpegDownloadRung({ file, orgId: file.member.organizationId, variant }),
          {
            onNone: () => ({
              key: file.objectUrl,
              cdn: file.bucket,
              fileName: file.fileName,
              mimeType: file.mimeType,
              format: "original" as const,
            }),
            onSome: (rung) => ({ ...rung, cdn: "aphrodite", format: "jpeg" as const }),
          },
        );

        const url = yield* getFile({ key: target.key, cdn: target.cdn, fileName: target.fileName });

        yield* analytics
          .sessionFromAuth({ user, member, org })
          .capture("file_download_url_issued", { file_id: file.id, format: target.format });

        return { url, fileName: target.fileName, mimeType: target.mimeType };
      }),
    )
    .handle(
      "createDownloadLink",
      Effect.fn("files.createDownloadLink")(function* ({ path: { id } }) {
        const { member } = yield* CurrentOrgAndMember;

        const file = yield* prepareFileDownload({ fileId: id, memberId: member.id });

        const shareId = createDownloadShareId();

        yield* Effect.annotateCurrentSpan({ shareId });

        yield* storeDownloadLink(shareId, {
          fileId: file.id,
        });

        return { shareId, fileName: file.fileName, mimeType: file.mimeType };
      }),
    )
    .handle(
      "resolveDownloadLink",
      Effect.fn("files.resolveDownloadLink.handler")(function* ({ path: { shareId } }) {
        const { user } = yield* CurrentSessionAndUser;
        const { getFile } = yield* S3Service;

        const file = yield* resolveDownloadLink({ shareId, userId: user.id });

        const url = yield* getFile({
          key: file.objectUrl,
          cdn: file.bucket,
          fileName: file.fileName,
          expireIn: Duration.toSeconds(DOWNLOAD_URL_EXPIRY),
        });

        return { url, fileName: file.fileName, mimeType: file.mimeType };
      }),
    ),
).pipe(Layer.provide(Layer.mergeAll(AuthMiddlewareLive, OrgMiddlewareLive, PaidMiddlewareLive)));
