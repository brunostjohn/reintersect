import { PrismaService } from "@reintersect/database";
import {
  isRetryableMuxError,
  MUX_READ_RETRY,
  Mux,
  type MuxTrack,
} from "@reintersect/effect/services";
import {
  applyAssetSnapshot,
  captureVideoOutcome,
  generatedTranscriptTrack,
  VIDEO_STALE_AFTER,
  VIDEO_TRANSCRIPT_WAIT,
} from "@reintersect/effect/videos";
import { Duration, Effect, Option } from "effect";
import { VideoScheduling } from "#videos/scheduling";

export interface FindPendingTranscriptsOptions {
  readonly nowMs: number;
  readonly take: number;
}

export const findPendingTranscripts = Effect.fn("videos.reconcile.findPendingTranscripts")(
  function* ({ nowMs, take }: FindPendingTranscriptsOptions) {
    const db = yield* PrismaService;

    return yield* db.videoAsset.findMany({
      where: {
        status: "Ready",
        transcriptStatus: "Pending",
        muxAssetId: { not: null },
        updatedAt: { lt: new Date(nowMs - Duration.toMillis(VIDEO_STALE_AFTER)) },
      },
      select: {
        fileUploadId: true,
        muxAssetId: true,
        transcriptTrackId: true,
        updatedAt: true,
      },
      orderBy: { updatedAt: "asc" },
      take,
    });
  },
);

export type PendingTranscript = Effect.Effect.Success<
  ReturnType<typeof findPendingTranscripts>
>[number];

interface ScheduleTrackFetchOptions {
  readonly transcript: PendingTranscript;
  readonly track: MuxTrack;
  readonly recorded: Option.Option<string>;
}

const scheduleTrackFetch = Effect.fn("videos.reconcile.scheduleTrackFetch")(function* ({
  transcript,
  track,
  recorded,
}: ScheduleTrackFetchOptions) {
  const videos = yield* VideoScheduling;

  const { fileUploadId } = transcript;
  const lostFetch = Option.liftPredicate(
    track.id,
    (id) => track.status === "ready" && transcript.transcriptTrackId === id,
  );

  yield* Option.match(
    Option.orElse(recorded, () => lostFetch),
    {
      onNone: () => Effect.void,
      onSome: (trackId) => videos.scheduleTranscriptFetch({ fileUploadId, trackId }),
    },
  );
});

const settleWithoutTranscript = Effect.fn("videos.reconcile.settleWithoutTranscript")(function* (
  fileUploadId: string,
) {
  const db = yield* PrismaService;

  yield* db.videoAsset.updateMany({
    where: { fileUploadId, transcriptStatus: "Pending", transcriptTrackId: null },
    data: { transcriptStatus: "None" },
  });
});

export interface ReconcileTranscriptOptions {
  readonly transcript: PendingTranscript;
  readonly nowMs: number;
}

export const reconcileTranscript = Effect.fn("videos.reconcile.transcript")(function* ({
  transcript,
  nowMs,
}: ReconcileTranscriptOptions) {
  const mux = yield* Mux;

  const { fileUploadId } = transcript;
  const muxAssetId = yield* Option.fromNullable(transcript.muxAssetId);

  yield* Effect.annotateCurrentSpan("file_upload.id", fileUploadId);
  const asset = yield* mux
    .retrieveAsset(muxAssetId)
    .pipe(Effect.retry({ schedule: MUX_READ_RETRY, while: isRetryableMuxError }));
  const snapshot = yield* applyAssetSnapshot(asset);
  const recorded = Option.flatMap(snapshot, (outcome) => outcome.transcriptTrackToFetch);
  const waitedOut =
    transcript.updatedAt.getTime() < nowMs - Duration.toMillis(VIDEO_TRANSCRIPT_WAIT);

  yield* Option.match(generatedTranscriptTrack(asset), {
    onNone: () => Effect.when(settleWithoutTranscript(fileUploadId), () => waitedOut),
    onSome: (track) => scheduleTrackFetch({ transcript, track, recorded }),
  });
  yield* Option.match(snapshot, {
    onNone: () => Effect.void,
    onSome: (outcome) => captureVideoOutcome(outcome, { stage: "processing" }),
  });
});
