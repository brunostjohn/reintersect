import type { Prisma } from "@reintersect/database/generatedClient";
import type { MuxAsset, MuxTrack } from "#services/mux/index";
import type { VideoTransitionOutcome } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect, Match, Option } from "effect";
import { erroredOutcome, unchangedOutcome } from "./outcome";
import { findVideoFileUploadId } from "./resolve";
import {
  assetSnapshotPatch,
  errorMessageFor,
  failureReasonFor,
  generatedTranscriptTrack,
} from "./snapshot";

const PROCESSING_TIMED_OUT_MESSAGE = "Processing timed out";

const failTranscript = Effect.fn("videos.failTranscript")(function* (
  where: Prisma.VideoAssetWhereInput,
) {
  const db = yield* PrismaService;

  const { count } = yield* db.videoAsset.updateMany({
    where: { ...where, transcriptStatus: { in: ["Pending", "None"] } },
    data: { transcriptStatus: "Failed" },
  });

  return count > 0;
});

export const failPendingTranscript = (fileUploadId: string) => failTranscript({ fileUploadId });

const ownedBy = (muxAssetId: string) => ({ OR: [{ muxAssetId }, { muxAssetId: null }] });

export interface ApplyTrackSnapshotOptions {
  readonly fileUploadId: string;
  readonly muxAssetId: string;
  readonly track: MuxTrack;
}

export const applyTrackSnapshot = Effect.fn("videos.applyTrackSnapshot")(function* ({
  fileUploadId,
  muxAssetId,
  track,
}: ApplyTrackSnapshotOptions) {
  const db = yield* PrismaService;

  if (track.type !== "text" || track.textSource !== "generated_vod")
    return unchangedOutcome(fileUploadId);

  yield* Effect.annotateCurrentSpan({
    "file_upload.id": fileUploadId,
    "video.track_status": track.status,
  });
  const transcript = yield* Match.value(track.status).pipe(
    Match.when("ready", () =>
      db.videoAsset
        .updateMany({
          where: {
            fileUploadId,
            AND: [
              ownedBy(muxAssetId),
              { OR: [{ transcriptTrackId: null }, { transcriptTrackId: { not: track.id } }] },
            ],
          },
          data: { transcriptTrackId: track.id, transcriptStatus: "Pending" },
        })
        .pipe(
          Effect.map(({ count }) => ({
            transcriptTrackToFetch: Option.liftPredicate(track.id, () => count > 0),
            transcriptBecameFailed: false,
          })),
        ),
    ),
    Match.when("errored", () =>
      failTranscript({ fileUploadId, ...ownedBy(muxAssetId) }).pipe(
        Effect.map((transcriptBecameFailed) => ({
          transcriptTrackToFetch: Option.none<string>(),
          transcriptBecameFailed,
        })),
      ),
    ),
    Match.orElse(() =>
      Effect.succeed({
        transcriptTrackToFetch: Option.none<string>(),
        transcriptBecameFailed: false,
      }),
    ),
  );

  return { ...unchangedOutcome(fileUploadId), ...transcript };
});

const applyStatus = Effect.fn("videos.applyAssetStatus")(function* (
  fileUploadId: string,
  asset: MuxAsset,
) {
  const db = yield* PrismaService;

  const patch = assetSnapshotPatch(asset);
  const settling = {
    fileUploadId,
    muxAssetId: asset.id,
    status: { in: ["Uploading" as const, "Preparing" as const] },
  };

  return yield* Match.value(asset.status).pipe(
    Match.when("ready", () =>
      Effect.gen(function* () {
        const ready = yield* db.videoAsset.updateMany({
          where: settling,
          data: {
            status: "Ready",
            playbackId: patch.playbackId,
            durationMs: patch.durationMs,
            aspectRatio: patch.aspectRatio,
            resolutionTier: patch.resolutionTier,
            errorMessage: null,
          },
        });

        yield* Effect.when(
          Effect.all([
            db.fileUpload.updateMany({
              where: { id: fileUploadId, status: "Pending" },
              data: { status: "Uploaded" },
            }),
            db.fileUpload.updateMany({
              where: { id: fileUploadId, status: "Uploaded" },
              data: { transformStatus: "Pending" },
            }),
          ]),
          () => ready.count > 0,
        );

        return { ...unchangedOutcome(fileUploadId), becameReady: ready.count > 0 };
      }),
    ),
    Match.when("errored", () =>
      db.videoAsset
        .updateMany({
          where: settling,
          data: { status: "Errored", errorMessage: errorMessageFor(asset.errorType) },
        })
        .pipe(
          Effect.map(({ count }) =>
            erroredOutcome({ fileUploadId, count, reason: failureReasonFor(asset.errorType) }),
          ),
        ),
    ),
    Match.when("preparing", () =>
      db.videoAsset
        .updateMany({
          where: { fileUploadId, status: "Uploading" },
          data: { status: "Preparing" },
        })
        .pipe(Effect.as(unchangedOutcome(fileUploadId))),
    ),
    Match.exhaustive,
  );
});

export const applyAssetSnapshot = Effect.fn("videos.applyAssetSnapshot")(function* (
  asset: MuxAsset,
) {
  const db = yield* PrismaService;

  const resolved = yield* findVideoFileUploadId({
    passthrough: asset.passthrough,
    muxAssetId: asset.id,
    muxUploadId: asset.uploadId,
  });

  if (Option.isNone(resolved)) return Option.none<VideoTransitionOutcome>();

  const fileUploadId = resolved.value;
  const { staticRenditionStatus } = assetSnapshotPatch(asset);

  yield* Effect.annotateCurrentSpan({
    "file_upload.id": fileUploadId,
    "video.asset_status": asset.status,
  });
  const outcome = yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.videoAsset.updateMany({
        where: { fileUploadId, muxAssetId: null },
        data: { muxAssetId: asset.id },
      });
      yield* Effect.when(
        db.videoAsset.updateMany({
          where: { fileUploadId, muxUploadId: null },
          data: { muxUploadId: asset.uploadId },
        }),
        () => asset.uploadId !== null,
      );

      const status = yield* applyStatus(fileUploadId, asset);

      yield* Effect.when(
        db.videoAsset.updateMany({
          where: { fileUploadId, muxAssetId: asset.id, staticRenditionStatus: "Pending" },
          data: { staticRenditionStatus },
        }),
        () => staticRenditionStatus !== "Pending",
      );

      const track = yield* Option.match(generatedTranscriptTrack(asset), {
        onNone: () => Effect.succeed(unchangedOutcome(fileUploadId)),
        onSome: (generated) =>
          applyTrackSnapshot({ fileUploadId, muxAssetId: asset.id, track: generated }),
      });

      return {
        ...status,
        transcriptTrackToFetch: track.transcriptTrackToFetch,
        transcriptBecameFailed: track.transcriptBecameFailed,
      };
    }),
  );

  return Option.some(outcome);
});

export interface MarkProcessingTimedOutOptions {
  readonly fileUploadId: string;
}

export const markProcessingTimedOut = Effect.fn("videos.markProcessingTimedOut")(function* ({
  fileUploadId,
}: MarkProcessingTimedOutOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("file_upload.id", fileUploadId);
  const { count } = yield* db.videoAsset.updateMany({
    where: { fileUploadId, status: "Preparing" },
    data: { status: "Errored", errorMessage: PROCESSING_TIMED_OUT_MESSAGE },
  });

  return erroredOutcome({ fileUploadId, count, reason: "timed_out" });
});
