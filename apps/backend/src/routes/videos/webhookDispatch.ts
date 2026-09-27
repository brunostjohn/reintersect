import type { KnownMuxWebhookEvent, MuxWebhookEvent } from "@reintersect/effect/services";
import type { VideoTransitionOutcome, VideoUploadFailure } from "@reintersect/effect/videos";
import {
  BackgroundJobs,
  VIDEO_TRANSCRIPT_JOB_OPTIONS,
  videoTranscriptDeduplication,
} from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { isKnownMuxEvent, toMuxAsset, toMuxTrack } from "@reintersect/effect/services";
import {
  applyAssetSnapshot,
  applyTrackSnapshot,
  captureVideoOutcome,
  findVideoFileUploadId,
  markAssetDeleted,
  markUploadAssetCreated,
  markUploadFailed,
  resolveVideoFileUploadId,
} from "@reintersect/effect/videos";
import { Effect, Match, Option } from "effect";
import { scheduleImageTransform } from "#imageTransforms";
import { scheduleAssetSync } from "#meilisearchSync";

type EventData<Type extends KnownMuxWebhookEvent["type"]> = Extract<
  KnownMuxWebhookEvent,
  { readonly type: Type }
>["data"];

type UploadData = EventData<"video.upload.asset_created">;

type AssetData = EventData<"video.asset.ready">;

type TrackData = EventData<"video.asset.track.ready">;

type StaticRenditionData = EventData<"video.asset.static_rendition.ready">;

type StaticRenditionStatus = "Ready" | "Skipped" | "Errored";

const unapplied = Effect.annotateCurrentSpan("mux.webhook.unapplied", true);

const scheduleTranscriptFetch = Effect.fn("videos.webhook.scheduleTranscriptFetch")(function* (
  fileUploadId: string,
  trackId: string,
) {
  const schedule = yield* BackgroundJobs;

  yield* schedule("fetch-video-transcript", {
    payload: { fileUploadId, trackId },
    ...VIDEO_TRANSCRIPT_JOB_OPTIONS,
    deduplication: videoTranscriptDeduplication(fileUploadId, trackId),
  }).pipe(
    Effect.catchTags({
      AddJobError: (cause) =>
        Effect.logError("Failed to schedule a video transcript fetch", { cause, fileUploadId }),
      GetQueueError: (cause) =>
        Effect.logError("Failed to schedule a video transcript fetch", { cause, fileUploadId }),
    }),
  );
});

const scheduleFollowUps = ({
  fileUploadId,
  becameReady,
  transcriptTrackToFetch,
}: VideoTransitionOutcome) =>
  Effect.all([
    Effect.when(
      Effect.all([
        scheduleImageTransform({ _tag: "file", fileUploadId }),
        scheduleAssetSync(fileUploadId),
      ]),
      () => becameReady,
    ),
    Option.match(transcriptTrackToFetch, {
      onNone: () => Effect.void,
      onSome: (trackId) => scheduleTranscriptFetch(fileUploadId, trackId),
    }),
  ]);

const resolveUpload = (data: UploadData) =>
  resolveVideoFileUploadId({
    passthrough: data.new_asset_settings?.passthrough ?? null,
    muxAssetId: null,
    muxUploadId: data.id,
  });

const onUploadAssetCreated = Effect.fn("videos.webhook.uploadAssetCreated")(function* (
  data: UploadData,
) {
  const fileUploadId = yield* resolveUpload(data);
  const target = Option.all({ fileUploadId, muxAssetId: Option.fromNullable(data.asset_id) });

  if (Option.isNone(target)) return yield* unapplied;

  yield* markUploadAssetCreated(target.value);
});

interface UploadFailedOptions {
  readonly data: UploadData;
  readonly reason: Extract<VideoUploadFailure, "Errored" | "Cancelled">;
}

const onUploadFailed = Effect.fn("videos.webhook.uploadFailed")(function* ({
  data,
  reason,
}: UploadFailedOptions) {
  const fileUploadId = yield* resolveUpload(data);

  if (Option.isNone(fileUploadId)) return yield* unapplied;

  const outcome = yield* markUploadFailed({ fileUploadId: fileUploadId.value, reason });

  yield* Effect.when(captureVideoOutcome(outcome, { stage: "upload" }), () => reason === "Errored");
});

const onAssetSnapshot = Effect.fn("videos.webhook.assetSnapshot")(function* (data: AssetData) {
  const outcome = yield* applyAssetSnapshot(toMuxAsset(data));

  if (Option.isNone(outcome)) return yield* unapplied;

  yield* scheduleFollowUps(outcome.value);
  yield* captureVideoOutcome(outcome.value, { stage: "processing" });
});

const onTrack = Effect.fn("videos.webhook.track")(function* (data: TrackData) {
  const fileUploadId = yield* resolveVideoFileUploadId({
    passthrough: null,
    muxAssetId: data.asset_id,
    muxUploadId: null,
  });
  const target = Option.all({ fileUploadId, track: toMuxTrack(data) });

  if (Option.isNone(target)) return yield* unapplied;

  const outcome = yield* applyTrackSnapshot({ ...target.value, muxAssetId: data.asset_id });

  yield* scheduleFollowUps(outcome);
  yield* captureVideoOutcome(outcome, { stage: "processing" });
});

interface StaticRenditionOptions {
  readonly data: StaticRenditionData;
  readonly status: StaticRenditionStatus;
}

const onStaticRendition = Effect.fn("videos.webhook.staticRendition")(function* ({
  data,
  status,
}: StaticRenditionOptions) {
  const db = yield* PrismaService;

  const { count } = yield* db.videoAsset.updateMany({
    where: { muxAssetId: data.asset_id, staticRenditionStatus: "Pending" },
    data: { staticRenditionStatus: status },
  });

  yield* Effect.when(unapplied, () => count === 0);
});

const onAssetDeleted = Effect.fn("videos.webhook.assetDeleted")(function* (data: AssetData) {
  const fileUploadId = yield* findVideoFileUploadId({
    passthrough: data.passthrough ?? null,
    muxAssetId: data.id,
    muxUploadId: data.upload_id ?? null,
  });

  if (Option.isNone(fileUploadId)) return yield* unapplied;

  yield* markAssetDeleted({ fileUploadId: fileUploadId.value });
});

export const dispatchMuxEvent = Effect.fn("videos.webhook.dispatch")(function* (
  event: MuxWebhookEvent,
) {
  if (!isKnownMuxEvent(event))
    return yield* Effect.annotateCurrentSpan("mux.webhook.unknown", true);

  yield* Match.value(event).pipe(
    Match.discriminatorsExhaustive("type")({
      "video.upload.asset_created": ({ data }) => onUploadAssetCreated(data),
      "video.upload.errored": ({ data }) => onUploadFailed({ data, reason: "Errored" }),
      "video.upload.cancelled": ({ data }) => onUploadFailed({ data, reason: "Cancelled" }),
      "video.asset.created": ({ data }) => onAssetSnapshot(data),
      "video.asset.updated": ({ data }) => onAssetSnapshot(data),
      "video.asset.ready": ({ data }) => onAssetSnapshot(data),
      "video.asset.errored": ({ data }) => onAssetSnapshot(data),
      "video.asset.track.ready": ({ data }) => onTrack(data),
      "video.asset.track.errored": ({ data }) => onTrack(data),
      "video.asset.static_rendition.ready": ({ data }) =>
        onStaticRendition({ data, status: "Ready" }),
      "video.asset.static_rendition.errored": ({ data }) =>
        onStaticRendition({ data, status: "Errored" }),
      "video.asset.static_rendition.skipped": ({ data }) =>
        onStaticRendition({ data, status: "Skipped" }),
      "video.asset.deleted": ({ data }) => onAssetDeleted(data),
    }),
  );
});
