import { S3Service } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option } from "effect";
import { ReconcileVideoAssetsDefinition } from "#jobDefinitions/reconcileVideoAssets";
import { implementJob } from "#lib/jobs/index";
import {
  findOrphanAgentVideos,
  findPendingRenditions,
  findPendingTranscripts,
  findStuckAssets,
  findStuckUploads,
  reconcileAsset,
  reconcileTranscript,
  reconcileUpload,
} from "#videos/reconcile/index";
import { VideoScheduling } from "#videos/scheduling";

const RECONCILE_BATCH_SIZE = 50;

const RECONCILE_CONCURRENCY = 2;

const isolated =
  (fileUploadId: string) =>
  <A, E, R>(self: Effect.Effect<A, E, R>) =>
    self.pipe(
      Effect.map(Option.some),
      Effect.tapErrorCause((cause) =>
        Effect.logWarning("Failed to reconcile a video", cause).pipe(
          Effect.annotateLogs({ fileUploadId }),
        ),
      ),
      Effect.orElseSucceed(() => Option.none<A>()),
    );

export const ReconcileVideoAssets = implementJob(ReconcileVideoAssetsDefinition, {
  run: Effect.fn("ReconcileVideoAssetsJob.run")(function* () {
    const videos = yield* VideoScheduling;
    const s3 = yield* S3Service;

    const nowMs = yield* Clock.currentTimeMillis;
    const window = { nowMs, take: RECONCILE_BATCH_SIZE };
    const uploads = yield* findStuckUploads(window);
    const assets = yield* findStuckAssets(window);
    const renditions = yield* findPendingRenditions(window);
    const transcripts = yield* findPendingTranscripts(window);
    const orphans = yield* findOrphanAgentVideos({
      ...window,
      bucket: s3.agentAttachmentsBucket,
    });

    const total =
      uploads.length + assets.length + renditions.length + transcripts.length + orphans.length;

    if (total === 0) return;

    const options = { concurrency: RECONCILE_CONCURRENCY };
    const reconciledUploads = yield* Effect.forEach(
      uploads,
      (upload) => reconcileUpload({ upload, nowMs }).pipe(isolated(upload.fileUploadId)),
      options,
    );
    const reconciledAssets = yield* Effect.forEach(
      [...assets, ...renditions],
      (asset) => reconcileAsset({ asset, nowMs }).pipe(isolated(asset.fileUploadId)),
      options,
    );
    const reconciledTranscripts = yield* Effect.forEach(
      transcripts,
      (transcript) =>
        reconcileTranscript({ transcript, nowMs }).pipe(isolated(transcript.fileUploadId)),
      options,
    );
    const ingested = yield* Effect.forEach(
      orphans,
      ({ id }) => videos.scheduleIngest(id).pipe(isolated(id)),
      options,
    );
    const counts = {
      uploadCount: uploads.length,
      assetCount: assets.length,
      renditionCount: renditions.length,
      transcriptCount: transcripts.length,
      orphanCount: orphans.length,
      failedCount:
        total -
        Array.getSomes([
          ...reconciledUploads,
          ...reconciledAssets,
          ...reconciledTranscripts,
          ...ingested,
        ]).length,
    };

    yield* Effect.annotateCurrentSpan(counts);
    yield* Effect.logInfo("Reconciled video assets", counts);
  }),
});
