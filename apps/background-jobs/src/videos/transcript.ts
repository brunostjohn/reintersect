import { PrismaService } from "@reintersect/database";
import { AnalyticsService, type MuxTranscriptCue } from "@reintersect/effect/services";
import { failPendingTranscript } from "@reintersect/effect/videos";
import { Array, Effect, Option } from "effect";

export type VideoTranscriptFailureCategory = "mux" | "storage" | "internal";

export interface PersistTranscriptOptions {
  readonly fileUploadId: string;
  readonly trackId: string;
  readonly cues: ReadonlyArray<MuxTranscriptCue>;
}

export const persistTranscript = Effect.fn("videos.transcript.persist")(function* ({
  fileUploadId,
  trackId,
  cues,
}: PersistTranscriptOptions) {
  const db = yield* PrismaService;

  return yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.videoAssetTranscriptCue.deleteMany({ where: { fileUploadId } });
      yield* db.videoAssetTranscriptCue.createMany({
        data: Array.map(cues, ({ startMs, endMs, text }, seq) => ({
          fileUploadId,
          seq,
          startMs,
          endMs,
          text,
        })),
      });

      const { count } = yield* db.videoAsset.updateMany({
        where: {
          fileUploadId,
          OR: [
            { transcriptStatus: { not: "Ready" } },
            { transcriptTrackId: null },
            { transcriptTrackId: { not: trackId } },
          ],
        },
        data: { transcriptStatus: "Ready", transcriptTrackId: trackId },
      });

      yield* db.fileUploadDerivative.updateMany({
        where: { fileUploadId },
        data: { derivationRevision: 0 },
      });

      return count > 0;
    }),
  );
});

const isReportedCategory = (
  category: VideoTranscriptFailureCategory,
): category is Exclude<VideoTranscriptFailureCategory, "internal"> => category !== "internal";

export interface MarkTranscriptFailedOptions {
  readonly fileUploadId: string;
  readonly category: VideoTranscriptFailureCategory;
}

export const markTranscriptFailed = Effect.fn("videos.transcript.markFailed")(function* ({
  fileUploadId,
  category,
}: MarkTranscriptFailedOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const becameFailed = yield* failPendingTranscript(fileUploadId);
  const reported = Option.liftPredicate(category, isReportedCategory);

  if (!becameFailed || Option.isNone(reported)) return;

  const file = yield* db.fileUpload
    .findUnique({
      where: { id: fileUploadId },
      select: { member: { select: { id: true, userId: true, organizationId: true } } },
    })
    .pipe(Effect.map(Option.fromNullable));

  yield* Option.match(file, {
    onNone: () => Effect.void,
    onSome: ({ member }) =>
      analytics
        .forSubject({ memberId: member.id, userId: member.userId, orgId: member.organizationId })
        .capture("video_transcript_failed", {
          file_upload_id: fileUploadId,
          category: reported.value,
        }),
  });
});
