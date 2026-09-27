import { PrismaService } from "@reintersect/database";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { ImageTransform, S3Service } from "@reintersect/effect/services";
import { Effect, Match, Schema } from "effect";
import { knownCdnPrefixes } from "#assets/cdnPrefixes";
import { readUploadBytes } from "#assets/readUploadBytes";
import { makeTransformImageDatabase } from "#jobs/transformImage/database";
import { runTransformImage } from "#jobs/transformImage/run";
import {
  TransformTargetSchema,
  transformTargetId,
  type UploadObjectRef,
} from "#jobs/transformImage/types";
import { createJob } from "#lib/jobs/index";
import { CustomEmojiCaptionScheduler } from "#services/customEmojiCaptionScheduling";
import { deriveEmojiColourMap } from "#services/emojiColours";
import { SearchSyncScheduler } from "#services/searchSync";
import { VideoMedia } from "#services/videoMedia";

const TRANSFORM_IMAGE_CONCURRENCY = 2;
const POSTER_FRAME_MIN_MS = 1000;
const POSTER_FRAME_POSITION = 0.1;

export const TransformImage = createJob({
  id: "transform-image",
  concurrency: TRANSFORM_IMAGE_CONCURRENCY,
  payload: Schema.Struct({ target: TransformTargetSchema }),
  run: Effect.fn("TransformImageJob.run")(function* ({ target }) {
    const db = yield* PrismaService;
    const s3 = yield* S3Service;
    const imageTransform = yield* ImageTransform;
    const captions = yield* CustomEmojiCaptionScheduler;
    const searchSync = yield* SearchSyncScheduler;
    const videoMedia = yield* VideoMedia;

    yield* Effect.annotateCurrentSpan({
      targetId: transformTargetId(target),
      targetKind: target._tag,
    });

    const cdnPrefixes = yield* knownCdnPrefixes;
    yield* runTransformImage({
      cdnPrefixes,
      database: makeTransformImageDatabase(db),
      read: (object: UploadObjectRef) =>
        readUploadBytes(object).pipe(Effect.provideService(S3Service, s3)),
      readPosterFrame: ({ playbackId, durationMs }) =>
        videoMedia.fetchFrame({
          playbackId,
          timeMs: Math.max(
            POSTER_FRAME_MIN_MS,
            Math.floor((durationMs ?? 0) * POSTER_FRAME_POSITION),
          ),
          width: 1920,
        }),
      upload: s3.uploadFile,
      deleteKeys: s3.deleteFiles,
      probe: imageTransform.probe,
      render: imageTransform.renderVariant,
      encodeBlurhash: imageTransform.encodeBlurhash,
      colourMap: (source: Uint8Array) =>
        deriveEmojiColourMap(source).pipe(Effect.provideService(ImageTransform, imageTransform)),
      scheduleEmojiCaption: captions.scheduleCaption,
      scheduleAssetSync: searchSync.scheduleAssetSync,
      target,
    });
  }),
  onFinalFailure: Effect.fn("TransformImageJob.onFinalFailure")(function* ({ target }) {
    const db = yield* PrismaService;

    yield* Match.value(target).pipe(
      Match.tag("file", ({ fileUploadId }) =>
        db.fileUpload
          .updateMany({
            where: {
              id: fileUploadId,
              status: "Uploaded",
              transformRevision: { lt: LADDER_REVISION },
            },
            data: { transformStatus: "Failed" },
          })
          .pipe(Effect.asVoid),
      ),
      Match.orElse(() => Effect.void),
    );
  }),
});
