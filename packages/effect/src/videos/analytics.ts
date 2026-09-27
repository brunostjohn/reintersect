import type { CaptureVideoOutcomeOptions, VideoTransitionOutcome } from "./types";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option } from "effect";
import { AnalyticsService } from "#services/analytics/index";
import { MUX_BUCKET } from "./constants";
import { durationBucket, orientationFor } from "./snapshot";

const loadUploader = Effect.fn("videos.loadUploader")(function* (fileUploadId: string) {
  const db = yield* PrismaService;

  return yield* db.fileUpload
    .findUnique({
      where: { id: fileUploadId },
      select: {
        bucket: true,
        createdAt: true,
        member: { select: { id: true, userId: true, organizationId: true } },
        videoAsset: { select: { durationMs: true, aspectRatio: true, resolutionTier: true } },
      },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.catchAll((error) =>
        Effect.logWarning("Loading the video analytics subject failed", { tag: error._tag }).pipe(
          Effect.as(Option.none()),
        ),
      ),
    );
});

export const captureVideoOutcome = Effect.fn("videos.captureVideoOutcome")(function* (
  outcome: VideoTransitionOutcome,
  { stage }: CaptureVideoOutcomeOptions,
) {
  const analytics = yield* AnalyticsService;

  if (!(outcome.becameReady || outcome.becameErrored || outcome.transcriptBecameFailed)) return;

  const loaded = yield* loadUploader(outcome.fileUploadId);

  if (Option.isNone(loaded)) return;

  const { bucket, createdAt, member, videoAsset } = loaded.value;
  const source = bucket === MUX_BUCKET ? "direct_upload" : "agent";
  const session = analytics.forSubject({
    memberId: member.id,
    userId: member.userId,
    orgId: member.organizationId,
  });
  const nowMs = yield* Clock.currentTimeMillis;
  const durationMs = videoAsset?.durationMs ?? 0;

  yield* Effect.when(
    session.capture("video_asset_ready", {
      file_upload_id: outcome.fileUploadId,
      source,
      duration_seconds: Math.round(durationMs / 1000),
      duration_bucket: durationBucket(durationMs),
      resolution_tier: videoAsset?.resolutionTier ?? null,
      orientation: orientationFor(videoAsset?.aspectRatio ?? null),
      processing_seconds: Math.max(0, Math.round((nowMs - createdAt.getTime()) / 1000)),
    }),
    () => outcome.becameReady,
  );
  yield* Option.match(outcome.failureReason, {
    onNone: () => Effect.void,
    onSome: (reason) =>
      session.capture("video_asset_failed", {
        file_upload_id: outcome.fileUploadId,
        source,
        stage,
        reason,
      }),
  });
  yield* Effect.when(
    session.capture("video_transcript_failed", {
      file_upload_id: outcome.fileUploadId,
      category: "mux",
    }),
    () => outcome.transcriptBecameFailed,
  );
});
