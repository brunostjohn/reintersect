import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { getMatchingNodes } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, Effect, Option, Schema } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { VIDEO_INGEST_JOB_OPTIONS, videoIngestDeduplication } from "#exports/videoIngest";
import { LocatedUploadSchema, rewriteVideoUploadDocument } from "#jobs/backfillVideoFileNodes";
import { SearchSyncScheduler } from "#services/searchSync";
import { loadLocatedDocument } from "#videos/fileNodeDocuments";
import { LEGACY_VIDEO_BUCKETS } from "#videos/legacyVideoUploads";
import { defineBackfill } from "./definition";
import {
  discoverFailedVideoIngests,
  discoverVideoRewrites,
  workspaceFilter,
} from "./mediaDiscovery";
import { mediaJobState } from "./mediaProcessing";
import { BackfillItemFailed } from "./types";

const loadVideoUpload = Effect.fn("backfills.videos.load")(function* (
  request: ProcessBackfillOptions,
) {
  const db = yield* PrismaService;

  return yield* db.fileUpload
    .findFirst({
      where: {
        id: request.target.id,
        status: "Uploaded",
        mimeType: { startsWith: "video/" },
        createdAt: { lte: request.cutoff },
        member: { organizationId: workspaceFilter(request.scope) },
      },
      select: {
        id: true,
        fileName: true,
        fileSize: true,
        mimeType: true,
        bucket: true,
        uploadLocation: true,
        locationId: true,
        videoAsset: { select: { status: true, muxAssetId: true, playbackId: true } },
      },
    })
    .pipe(Effect.map(Option.fromNullable));
});

const processVideoIngest = Effect.fn("backfills.videos.ingest")(function* (
  request: ProcessBackfillOptions,
) {
  const jobs = yield* BackgroundJobs;

  const upload = yield* loadVideoUpload(request);

  if (Option.isNone(upload))
    return { status: "skipped", reason: "missing_or_out_of_scope" } as const;

  const asset = Option.fromNullable(upload.value.videoAsset);

  if (Option.isSome(asset) && asset.value.status === "Ready" && asset.value.playbackId !== null) {
    return { status: "succeeded" } as const;
  }

  const state = yield* mediaJobState(request, "ingest-video-to-mux");

  if (state === "active")
    return { status: "pending", checkpoint: request.checkpoint ?? {} } as const;
  if (Option.isSome(asset) && asset.value.muxAssetId !== null) {
    if (asset.value.status === "Errored")
      return yield* new BackfillItemFailed({ code: "video_ingest_failed" });

    return {
      status: "pending",
      checkpoint: { ...request.checkpoint, ingestStarted: true },
    } as const;
  }
  if (state === "completed") return yield* new BackfillItemFailed({ code: "video_ingest_failed" });

  const job = yield* jobs("ingest-video-to-mux", {
    payload: { fileUploadId: request.target.id },
    ...VIDEO_INGEST_JOB_OPTIONS,
    idempotencyKey: `backfill-${request.itemId}-ingest`,
    deduplication: videoIngestDeduplication(request.target.id),
    removeOnComplete: { age: 172_800 },
    removeOnFail: { age: 172_800 },
  });

  if (!job.id) return yield* new BackfillItemFailed({ code: "queue_job_id_missing" });

  return {
    status: "pending",
    checkpoint: {
      ...request.checkpoint,
      queue: "ingest-video-to-mux",
      jobId: job.id,
      itemId: request.itemId,
    },
  } as const;
});

const processVideoRewrite = Effect.fn("backfills.videos.rewrite")(function* (
  request: ProcessBackfillOptions,
) {
  const db = yield* PrismaService;
  const search = yield* SearchSyncScheduler;

  const file = yield* loadVideoUpload(request);

  if (Option.isNone(file)) return { status: "skipped", reason: "missing_or_out_of_scope" } as const;

  const upload = Schema.decodeUnknownOption(LocatedUploadSchema)({
    ...file.value,
    location: file.value.uploadLocation,
  });

  if (Option.isNone(upload))
    return { status: "skipped", reason: "document_location_missing" } as const;

  const loaded = yield* loadLocatedDocument(upload.value);

  if (Option.isNone(loaded)) return { status: "skipped", reason: "document_deleted" } as const;

  const alreadyRewritten = Array.some(
    getMatchingNodes(loaded.value.content, "video"),
    (node) => node.attrs?.id === upload.value.id,
  );
  const needsRewrite = Array.some(
    getMatchingNodes(loaded.value.content, "file"),
    (node) => node.attrs?.id === upload.value.id,
  );

  if (!(alreadyRewritten || needsRewrite))
    return { status: "skipped", reason: "file_node_removed" } as const;

  if (needsRewrite) {
    if (!Array.some(LEGACY_VIDEO_BUCKETS, (bucket) => bucket === file.value.bucket)) {
      return { status: "skipped", reason: "unsupported_source" } as const;
    }

    const converted = yield* db.$transaction(
      rewriteVideoUploadDocument({ dryRun: false, upload: upload.value }),
      { isolationLevel: "Serializable" },
    );

    if (Option.isNone(converted))
      return { status: "skipped", reason: "no_valid_file_node" } as const;

    yield* Effect.forEach(Option.toArray(converted.value), search.schedulePostSync, {
      discard: true,
    }).pipe(
      Effect.catchTags({
        AddJobError: () =>
          Effect.logWarning("Could not schedule search after a backfill video rewrite", {
            fileUploadId: request.target.id,
          }),
        GetQueueError: () =>
          Effect.logWarning("Could not schedule search after a backfill video rewrite", {
            fileUploadId: request.target.id,
          }),
      }),
    );
  }

  return yield* processVideoIngest({
    ...request,
    checkpoint: { ...request.checkpoint, rewritten: true },
  });
});

export const VideoFileNodesBackfill = defineBackfill({
  id: "video-file-nodes",
  title: "Video file nodes",
  description: "Convert legacy video attachments into playable video nodes.",
  completion: "The document rewrite is committed and the video becomes playable.",
  version: 1,
  maxConcurrency: 1,
  parameters: Schema.Struct({}),
  discover: discoverVideoRewrites,
  process: processVideoRewrite,
});

export const FailedVideoIngestsBackfill = defineBackfill({
  id: "failed-video-ingests",
  title: "Failed video ingests",
  description: "Retry video ingests that failed before a provider asset was recorded.",
  completion: "The video becomes playable or reaches terminal failure.",
  version: 1,
  maxConcurrency: 2,
  parameters: Schema.Struct({}),
  discover: discoverFailedVideoIngests,
  process: processVideoIngest,
});
