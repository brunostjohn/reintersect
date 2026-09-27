import type { MarkUploadFailedOptions } from "@reintersect/effect/videos";
import { RateLimiter } from "@effect/experimental";
import { HttpApiBuilder } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { NotFoundError, RateLimitError } from "@reintersect/effect/errors";
import { AnalyticsService, isRetryableMuxError, Mux } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import {
  captureVideoOutcome,
  MAX_VIDEO_UPLOAD_BYTES,
  markUploadAssetCreated,
  markUploadFailed,
} from "@reintersect/effect/videos";
import { Duration, Effect, Layer, Match, Option, Schedule } from "effect";
import { Api } from "#api";
import { CurrentPaid, PaidMiddlewareLive } from "#middleware/index";
import {
  VideoUploadFailedError,
  VideoUploadNotReceivedError,
  VideoUploadRejectedError,
  withVideoInfrastructureErrors,
} from "./errors";

export const VIDEO_UPLOADS_PER_WINDOW = 20;

export const VIDEO_UPLOAD_BYTES_PER_WINDOW = 20_000_000_000;

export const VIDEO_UPLOAD_WINDOW = Duration.hours(1);

const COMPLETE_POLL = Schedule.exponential("500 millis", 1.5).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(4)),
);

const VIDEO_MIME_TYPE_PATTERN = /^video\/[\w.+-]+$/;

const videoUploadKey = (memberId: string) => `video::upload::${memberId}`;

const notFound = () => new NotFoundError({ message: "Video upload not found" });

const failUpload = (options: MarkUploadFailedOptions) =>
  markUploadFailed(options).pipe(
    Effect.tap((outcome) =>
      Effect.when(
        captureVideoOutcome(outcome, { stage: "upload" }),
        () => options.reason !== "Cancelled",
      ),
    ),
    Effect.zipRight(Effect.fail(new VideoUploadFailedError(options))),
  );

export const VideoUploadsApiLive = HttpApiBuilder.group(Api, "VideoUploads", (handlers) =>
  handlers
    .handle(
      "createVideoUpload",
      Effect.fn("videos.createUpload")(function* ({ payload: { fileName, mimeType, fileSize } }) {
        const { member, org, user } = yield* CurrentPaid;
        const db = yield* PrismaService;
        const mux = yield* Mux;
        const ratelimiter = yield* RateLimiter.RateLimiter;
        const analytics = yield* AnalyticsService;

        yield* Match.value({ mimeType, fileSize }).pipe(
          Match.when({ mimeType: (type) => !VIDEO_MIME_TYPE_PATTERN.test(type) }, () =>
            Effect.fail(new VideoUploadRejectedError({ reason: "UnsupportedType" })),
          ),
          Match.when({ fileSize: (size) => size > MAX_VIDEO_UPLOAD_BYTES }, () =>
            Effect.fail(new VideoUploadRejectedError({ reason: "TooLarge" })),
          ),
          Match.orElse(() => Effect.void),
        );
        yield* Effect.all([
          ratelimiter.consume({
            key: videoUploadKey(member.id),
            limit: VIDEO_UPLOADS_PER_WINDOW,
            window: VIDEO_UPLOAD_WINDOW,
            onExceeded: "fail",
          }),
          ratelimiter.consume({
            key: `${videoUploadKey(member.id)}::bytes`,
            limit: VIDEO_UPLOAD_BYTES_PER_WINDOW,
            window: VIDEO_UPLOAD_WINDOW,
            tokens: fileSize,
            onExceeded: "fail",
            algorithm: "token-bucket",
          }),
        ]).pipe(Effect.mapError((error) => new RateLimitError({ message: error.message })));

        const fileUploadId = createId();

        yield* Effect.annotateCurrentSpan({
          "file_upload.id": fileUploadId,
          "file_upload.size": fileSize,
          "file_upload.content_type": mimeType,
        });
        yield* db.$transaction(
          Effect.all([
            db.fileUpload.create({
              data: {
                id: fileUploadId,
                fileName,
                mimeType,
                fileSize,
                memberId: member.id,
                bucket: "mux",
                objectUrl: "pending",
                status: "Pending",
              },
            }),
            db.videoAsset.create({ data: { fileUploadId, orgId: org.id, status: "Uploading" } }),
          ]),
        );

        const upload = yield* mux
          .createDirectUpload({ passthrough: fileUploadId, corsOrigin: appUrl, title: fileName })
          .pipe(
            Effect.tapErrorTag("MuxError", () =>
              markUploadFailed({ fileUploadId, reason: "Errored" }),
            ),
          );

        yield* db.$transaction(
          Effect.all([
            db.fileUpload.update({ where: { id: fileUploadId }, data: { objectUrl: upload.id } }),
            db.videoAsset.update({ where: { fileUploadId }, data: { muxUploadId: upload.id } }),
          ]),
        );
        yield* analytics.sessionFromAuth({ user, member, org }).capture("video_upload_created", {
          file_upload_id: fileUploadId,
          byte_size: fileSize,
          content_type: mimeType,
        });

        return { fileUploadId, uploadId: upload.id, uploadUrl: upload.url };
      }, withVideoInfrastructureErrors),
    )
    .handle(
      "completeVideoUpload",
      Effect.fn("videos.completeUpload")(function* ({ path: { fileUploadId } }) {
        const { member } = yield* CurrentPaid;
        const db = yield* PrismaService;
        const mux = yield* Mux;

        yield* Effect.annotateCurrentSpan("file_upload.id", fileUploadId);

        const video = yield* db.fileUpload
          .findFirst({
            where: { id: fileUploadId, memberId: member.id },
            select: { status: true, videoAsset: { select: { status: true, muxUploadId: true } } },
          })
          .pipe(
            Effect.flatMap((file) =>
              Option.fromNullable(file).pipe(
                Option.flatMap(({ status, videoAsset }) =>
                  Option.fromNullable(videoAsset).pipe(
                    Option.map((asset) => ({ ...asset, fileStatus: status })),
                  ),
                ),
                Effect.orElseFail(notFound),
              ),
            ),
          );

        if (video.fileStatus === "Uploaded") {
          return { fileUploadId, status: video.status };
        }

        const muxUploadId = yield* Option.fromNullable(video.muxUploadId).pipe(
          Effect.orElseFail(notFound),
        );

        const upload = yield* mux.retrieveDirectUpload(muxUploadId).pipe(
          Effect.filterOrFail(
            ({ status }) => status !== "waiting",
            () => new VideoUploadNotReceivedError({ fileUploadId }),
          ),
          Effect.retry({
            schedule: COMPLETE_POLL,
            while: (error) =>
              error._tag === "VideoUploadNotReceivedError" || isRetryableMuxError(error),
          }),
        );

        yield* Match.value(upload.status).pipe(
          Match.when("asset_created", () =>
            Option.fromNullable(upload.assetId).pipe(
              Effect.orElseFail(() => new VideoUploadNotReceivedError({ fileUploadId })),
              Effect.flatMap((muxAssetId) => markUploadAssetCreated({ fileUploadId, muxAssetId })),
            ),
          ),
          Match.when("errored", () => failUpload({ fileUploadId, reason: "Errored" })),
          Match.when("cancelled", () => failUpload({ fileUploadId, reason: "Cancelled" })),
          Match.when("timed_out", () => failUpload({ fileUploadId, reason: "TimedOut" })),
          Match.when("waiting", () =>
            Effect.fail(new VideoUploadNotReceivedError({ fileUploadId })),
          ),
          Match.exhaustive,
        );

        const completed = yield* db.videoAsset
          .findUnique({ where: { fileUploadId }, select: { status: true } })
          .pipe(
            Effect.flatMap((asset) => Option.fromNullable(asset).pipe(Effect.orElseFail(notFound))),
          );

        return { fileUploadId, status: completed.status };
      }, withVideoInfrastructureErrors),
    ),
).pipe(Layer.provide(PaidMiddlewareLive));
