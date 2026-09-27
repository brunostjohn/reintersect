import type { AccessibleAsset } from "#assets/accessibleAsset";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";

export type VideoViewStatus = "processing" | "ready" | "failed";

export type TranscriptViewStatus = "ready" | "processing" | "unavailable";

type AccessibleVideoAsset = NonNullable<AccessibleAsset["videoAsset"]>;

const VIDEO_VIEW_STATUSES: Record<AccessibleVideoAsset["status"], VideoViewStatus> = {
  Uploading: "processing",
  Preparing: "processing",
  Ready: "ready",
  Errored: "failed",
};

const TRANSCRIPT_VIEW_STATUSES: Record<
  AccessibleVideoAsset["transcriptStatus"],
  TranscriptViewStatus
> = {
  Ready: "ready",
  Pending: "processing",
  None: "unavailable",
  Failed: "unavailable",
};

export const videoViewStatus = (videoAsset: Pick<AccessibleVideoAsset, "status">) =>
  VIDEO_VIEW_STATUSES[videoAsset.status];

export const transcriptViewStatus = (transcriptStatus: AccessibleVideoAsset["transcriptStatus"]) =>
  TRANSCRIPT_VIEW_STATUSES[transcriptStatus];

export interface LoadVideoTranscriptCuesOptions {
  readonly fileUploadId: string;
  readonly fromMs: number;
  readonly toMs: Option.Option<number>;
}

export const loadVideoTranscriptCues = Effect.fn("assets.loadVideoTranscriptCues")(function* ({
  fileUploadId,
  fromMs,
  toMs,
}: LoadVideoTranscriptCuesOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({
    "video.fromMs": fromMs,
    ...Option.match(toMs, { onNone: () => ({}), onSome: (ms) => ({ "video.toMs": ms }) }),
  });

  return yield* db.videoAssetTranscriptCue.findMany({
    where: {
      fileUploadId,
      endMs: { gt: fromMs },
      ...Option.match(toMs, { onNone: () => ({}), onSome: (lt) => ({ startMs: { lt } }) }),
    },
    orderBy: { seq: "asc" },
    select: { startMs: true, endMs: true, text: true },
  });
});
