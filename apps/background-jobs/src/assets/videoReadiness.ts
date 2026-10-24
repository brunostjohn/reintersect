import type {
  VideoAssetStatus,
  VideoStaticRenditionStatus,
  VideoTranscriptStatus,
} from "@reintersect/database/generatedClient";
import type { Audience } from "#ai/tools/audience";
import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect, Match, Option, Schedule } from "effect";
import { ToolAudience } from "#ai/tools/audience";
import { withSafeToolFailure } from "#ai/tools/lib";
import { loadAccessibleAsset } from "#assets/accessibleAsset";
import { assetMediaCategory } from "#assets/assetDocument";

export const VIDEO_POLL_SPACING = Duration.seconds(3);

export type VideoProcessingOutcome = "ready" | "failed" | "still_processing";

export interface VideoProgress {
  readonly status: VideoAssetStatus;
  readonly transcriptStatus: VideoTranscriptStatus;
  readonly staticRenditionStatus: VideoStaticRenditionStatus;
}

const TRANSCRIPT_SETTLED: Record<VideoTranscriptStatus, boolean> = {
  Ready: true,
  None: true,
  Failed: true,
  Pending: false,
};

const RENDITION_SETTLED: Record<VideoStaticRenditionStatus, boolean> = {
  Ready: true,
  Skipped: true,
  Errored: true,
  Pending: false,
};

const readyOutcome = ({ transcriptStatus, staticRenditionStatus }: VideoProgress) =>
  TRANSCRIPT_SETTLED[transcriptStatus] && RENDITION_SETTLED[staticRenditionStatus]
    ? ("ready" as const)
    : ("still_processing" as const);

export const videoProcessingOutcome = (progress: Option.Option<VideoProgress>) =>
  Option.match(progress, {
    onNone: () => "still_processing" as const,
    onSome: (row) =>
      Match.value(row.status).pipe(
        Match.when("Errored", () => "failed" as const),
        Match.when("Ready", () => readyOutcome(row)),
        Match.orElse(() => "still_processing" as const),
      ),
  });

const isSettled = (outcome: VideoProcessingOutcome) => outcome !== "still_processing";

export const readVideoProcessing = Effect.fn("assets.readVideoProcessing")(function* (
  fileUploadId: string,
) {
  const db = yield* PrismaService;

  const progress = yield* db.videoAsset.findUnique({
    where: { fileUploadId },
    select: { status: true, transcriptStatus: true, staticRenditionStatus: true },
  });

  return videoProcessingOutcome(Option.fromNullable(progress));
});

const settledSchedule = (maxWait: Duration.Duration) =>
  Schedule.spaced(VIDEO_POLL_SPACING).pipe(
    Schedule.jittered,
    Schedule.upTo(maxWait),
    Schedule.zipRight(Schedule.recurUntil(isSettled)),
  );

export interface AwaitVideoReadyOptions {
  readonly assetId: string;
  readonly audience: Audience;
  readonly maxWait: Duration.Duration;
}

export const awaitVideoReady = Effect.fn("assets.awaitVideoReady")(function* ({
  assetId,
  audience,
  maxWait,
}: AwaitVideoReadyOptions) {
  const startedAt = yield* Clock.currentTimeMillis;
  const asset = yield* loadAccessibleAsset(assetId).pipe(
    Effect.provideService(ToolAudience, audience),
  );
  const isVideo = assetMediaCategory(asset) === "video";

  const outcome = yield* Effect.if(isVideo, {
    onTrue: () =>
      withSafeToolFailure(readVideoProcessing(asset.id)).pipe(
        Effect.repeat(settledSchedule(maxWait)),
      ),
    onFalse: () => Effect.succeed<VideoProcessingOutcome>("ready"),
  });
  const finishedAt = yield* Clock.currentTimeMillis;
  const waitedMs = Math.max(0, finishedAt - startedAt);

  yield* Effect.annotateCurrentSpan({
    "file.id": asset.id,
    "video.is_video": isVideo,
    "video.wait_outcome": outcome,
    "video.waited_ms": waitedMs,
    "video.max_wait_ms": Duration.toMillis(maxWait),
  });

  return { outcome, waitedMs };
});
