import { PrismaService } from "@reintersect/database";
import {
  isRetryableMuxError,
  MUX_READ_RETRY,
  Mux,
  type MuxAsset,
} from "@reintersect/effect/services";
import {
  applyAssetSnapshot,
  captureVideoOutcome,
  markProcessingTimedOut,
  VIDEO_PROCESSING_TIMEOUT,
  VIDEO_STALE_AFTER,
  type VideoTransitionOutcome,
} from "@reintersect/effect/videos";
import { Duration, Effect, Option } from "effect";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { VideoScheduling } from "#videos/scheduling";

const STUCK_ASSET_SELECT = { fileUploadId: true, muxAssetId: true, updatedAt: true } as const;

export interface FindStuckAssetsOptions {
  readonly nowMs: number;
  readonly take: number;
}

export const findStuckAssets = Effect.fn("videos.reconcile.findStuckAssets")(function* ({
  nowMs,
  take,
}: FindStuckAssetsOptions) {
  const db = yield* PrismaService;

  return yield* db.videoAsset.findMany({
    where: {
      status: "Preparing",
      muxAssetId: { not: null },
      updatedAt: { lt: new Date(nowMs - Duration.toMillis(VIDEO_STALE_AFTER)) },
    },
    select: STUCK_ASSET_SELECT,
    orderBy: { updatedAt: "asc" },
    take,
  });
});

export const findPendingRenditions = Effect.fn("videos.reconcile.findPendingRenditions")(
  function* ({ nowMs, take }: FindStuckAssetsOptions) {
    const db = yield* PrismaService;

    return yield* db.videoAsset.findMany({
      where: {
        status: "Ready",
        staticRenditionStatus: "Pending",
        transcriptStatus: { not: "Pending" },
        muxAssetId: { not: null },
        updatedAt: {
          lt: new Date(nowMs - Duration.toMillis(VIDEO_STALE_AFTER)),
          gte: new Date(nowMs - Duration.toMillis(VIDEO_PROCESSING_TIMEOUT)),
        },
      },
      select: STUCK_ASSET_SELECT,
      orderBy: { updatedAt: "asc" },
      take,
    });
  },
);

export type StuckAsset = Effect.Effect.Success<ReturnType<typeof findStuckAssets>>[number];

const scheduleFollowUps = Effect.fn("videos.reconcile.scheduleFollowUps")(function* (
  outcome: VideoTransitionOutcome,
) {
  const videos = yield* VideoScheduling;
  const images = yield* Effect.serviceOption(ImageTransformScheduler);
  const searchSync = yield* Effect.serviceOption(SearchSyncScheduler);

  const { fileUploadId } = outcome;

  yield* Effect.when(
    Effect.all([
      Option.match(images, {
        onNone: () => Effect.void,
        onSome: (scheduler) => scheduler.scheduleTransform({ _tag: "file", fileUploadId }),
      }),
      Option.match(searchSync, {
        onNone: () => Effect.void,
        onSome: (scheduler) => scheduler.scheduleAssetSync(fileUploadId),
      }),
    ]),
    () => outcome.becameReady,
  );
  yield* Option.match(outcome.transcriptTrackToFetch, {
    onNone: () => Effect.void,
    onSome: (trackId) => videos.scheduleTranscriptFetch({ fileUploadId, trackId }),
  });
});

export interface ReconcileAssetOptions {
  readonly asset: StuckAsset;
  readonly nowMs: number;
}

export const reconcileAsset = Effect.fn("videos.reconcile.asset")(function* ({
  asset,
  nowMs,
}: ReconcileAssetOptions) {
  const mux = yield* Mux;

  const { fileUploadId } = asset;
  const muxAssetId = yield* Option.fromNullable(asset.muxAssetId);

  yield* Effect.annotateCurrentSpan("file_upload.id", fileUploadId);
  const retrieved = yield* mux.retrieveAsset(muxAssetId).pipe(
    Effect.retry({ schedule: MUX_READ_RETRY, while: isRetryableMuxError }),
    Effect.asSome,
    Effect.catchTag("MuxError", (error) =>
      Effect.if(!error.retryable && error.reason === "NotFound", {
        onTrue: () => Effect.succeed(Option.none<MuxAsset>()),
        onFalse: () => Effect.fail(error),
      }),
    ),
  );
  const snapshot = yield* Option.match(retrieved, {
    onNone: () => Effect.succeed(Option.none<VideoTransitionOutcome>()),
    onSome: applyAssetSnapshot,
  });

  yield* Option.match(snapshot, {
    onNone: () => Effect.void,
    onSome: (outcome) =>
      scheduleFollowUps(outcome).pipe(
        Effect.zipRight(captureVideoOutcome(outcome, { stage: "processing" })),
      ),
  });

  const stillPreparing = Option.match(retrieved, {
    onNone: () => true,
    onSome: ({ status }) => status === "preparing",
  });
  const timedOut =
    stillPreparing &&
    asset.updatedAt.getTime() < nowMs - Duration.toMillis(VIDEO_PROCESSING_TIMEOUT);

  yield* Effect.annotateCurrentSpan("video.timed_out", timedOut);
  yield* Effect.when(
    markProcessingTimedOut({ fileUploadId }).pipe(
      Effect.flatMap((outcome) => captureVideoOutcome(outcome, { stage: "processing" })),
    ),
    () => timedOut,
  );
});
