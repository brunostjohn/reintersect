import { PrismaService } from "@reintersect/database";
import { Cuid2Schema } from "@reintersect/effect/schema";
import {
  AnalyticsService,
  isRetryableMuxError,
  MUX_READ_RETRY,
  Mux,
  parseWebVtt,
} from "@reintersect/effect/services";
import {
  applyAssetSnapshot,
  captureVideoOutcome,
  durationBucket,
} from "@reintersect/effect/videos";
import { Effect, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { SearchSyncScheduler } from "#services/searchSync";
import { markTranscriptFailed, persistTranscript } from "#videos/transcript";

const FETCH_VIDEO_TRANSCRIPT_CONCURRENCY = 2;

const MUX_TRANSCRIPT_TIMEOUT = "2 minutes";

class VideoPlaybackPendingError extends Schema.TaggedError<VideoPlaybackPendingError>()(
  "VideoPlaybackPendingError",
  { fileUploadId: Schema.String },
) {}

interface FetchTranscriptOptions {
  readonly fileUploadId: string;
  readonly trackId: string;
}

interface ResolvePlaybackIdOptions {
  readonly fileUploadId: string;
  readonly muxAssetId: string | null;
}

const resolvePlaybackId = Effect.fn("videos.transcript.resolvePlaybackId")(function* ({
  fileUploadId,
  muxAssetId,
}: ResolvePlaybackIdOptions) {
  const mux = yield* Mux;

  if (muxAssetId === null) return yield* new VideoPlaybackPendingError({ fileUploadId });

  const asset = yield* mux
    .retrieveAsset(muxAssetId)
    .pipe(
      Effect.retry({ schedule: MUX_READ_RETRY, while: isRetryableMuxError }),
      Effect.timeout(MUX_TRANSCRIPT_TIMEOUT),
    );

  const snapshot = yield* applyAssetSnapshot(asset);

  yield* Option.match(snapshot, {
    onNone: () => Effect.void,
    onSome: (settled) => captureVideoOutcome(settled, { stage: "processing" }),
  });

  return yield* Option.fromNullable(asset.signedPlaybackId).pipe(
    Effect.orElseFail(() => new VideoPlaybackPendingError({ fileUploadId })),
  );
});

const fetchTranscript = Effect.fn("videos.transcript.fetch")(function* ({
  fileUploadId,
  trackId,
}: FetchTranscriptOptions) {
  const db = yield* PrismaService;
  const mux = yield* Mux;
  const analytics = yield* AnalyticsService;
  const searchSync = yield* Effect.serviceOption(SearchSyncScheduler);

  const loaded = yield* db.videoAsset
    .findUnique({
      where: { fileUploadId },
      select: {
        muxAssetId: true,
        playbackId: true,
        durationMs: true,
        transcriptStatus: true,
        transcriptTrackId: true,
        fileUpload: {
          select: {
            member: { select: { id: true, userId: true, organizationId: true } },
          },
        },
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(loaded)) {
    return yield* Effect.logInfo("Skipped video transcript", { fileUploadId, reason: "missing" });
  }

  const video = loaded.value;

  if (video.transcriptStatus === "Ready" && video.transcriptTrackId === trackId) {
    return yield* Effect.logInfo("Skipped video transcript", { fileUploadId, reason: "ready" });
  }

  const playbackId = yield* Option.match(Option.fromNullable(video.playbackId), {
    onNone: () => resolvePlaybackId({ fileUploadId, muxAssetId: video.muxAssetId }),
    onSome: Effect.succeed,
  });
  const body = yield* mux
    .fetchTextTrackVtt({ playbackId, trackId })
    .pipe(
      Effect.retry({ schedule: MUX_READ_RETRY, while: isRetryableMuxError }),
      Effect.timeout(MUX_TRANSCRIPT_TIMEOUT),
    );
  const cues = parseWebVtt(body);
  const flipped = yield* persistTranscript({ fileUploadId, trackId, cues });

  yield* Effect.annotateCurrentSpan({ "video.cue_count": cues.length, "video.flipped": flipped });
  yield* Option.match(searchSync, {
    onNone: () => Effect.void,
    onSome: (scheduler) => scheduler.scheduleAssetSync(fileUploadId),
  });

  if (!flipped) return;

  const { member } = video.fileUpload;

  yield* analytics
    .forSubject({ memberId: member.id, userId: member.userId, orgId: member.organizationId })
    .capture("video_transcript_ready", {
      file_upload_id: fileUploadId,
      cue_count: cues.length,
      duration_bucket: durationBucket(video.durationMs ?? 0),
    });
});

export const FetchVideoTranscript = createJob({
  id: "fetch-video-transcript",
  concurrency: FETCH_VIDEO_TRANSCRIPT_CONCURRENCY,
  payload: Schema.Struct({ fileUploadId: Cuid2Schema, trackId: Schema.String }),
  run: Effect.fn("FetchVideoTranscriptJob.run")(function* ({ fileUploadId, trackId }) {
    yield* Effect.annotateCurrentSpan({ fileUploadId });

    yield* fetchTranscript({ fileUploadId, trackId }).pipe(
      Effect.catchTag("MuxError", (error) =>
        Effect.if(error.retryable, {
          onTrue: () => Effect.fail(error),
          onFalse: () => markTranscriptFailed({ fileUploadId, category: "mux" }),
        }),
      ),
    );
  }),
  onFinalFailure: Effect.fn("FetchVideoTranscriptJob.onFinalFailure")(function* ({ fileUploadId }) {
    yield* markTranscriptFailed({ fileUploadId, category: "internal" });
  }),
});
