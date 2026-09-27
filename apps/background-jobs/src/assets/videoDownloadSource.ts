import type { AccessibleAsset } from "#assets/accessibleAsset";
import { Effect, Schema } from "effect";
import { readUploadBytes } from "#assets/readUploadBytes";
import { VideoMedia } from "#services/videoMedia";

export class VideoDownloadError extends Schema.TaggedError<VideoDownloadError>()(
  "VideoDownloadError",
  {
    reason: Schema.Literal("NotReady", "TooLarge", "Unavailable", "Failed", "Skipped"),
    message: Schema.String,
  },
) {}

export interface ChooseVideoDownloadSourceOptions {
  readonly asset: AccessibleAsset;
  readonly maxBytes: number;
}

const MUX_BUCKET = "mux";

const mp4FileName = (fileName: string) => {
  const dot = fileName.lastIndexOf(".");

  return `${dot > 0 ? fileName.slice(0, dot) : fileName}.mp4`;
};

const renditionUnavailable = ({ videoAsset }: AccessibleAsset) => {
  if (videoAsset?.status === "Errored" || videoAsset?.staticRenditionStatus === "Errored") {
    return new VideoDownloadError({
      reason: "Failed",
      message: "The video could not be processed.",
    });
  }
  if (videoAsset?.staticRenditionStatus === "Skipped") {
    return new VideoDownloadError({
      reason: "Skipped",
      message: "No downloadable rendition exists for this video.",
    });
  }

  return new VideoDownloadError({ reason: "NotReady", message: "The video is still processing." });
};

export interface VideoDownloadCandidate {
  readonly bucket: string;
  readonly videoAsset: Pick<
    NonNullable<AccessibleAsset["videoAsset"]>,
    "status" | "staticRenditionStatus"
  > | null;
}

const renditionReady = ({ videoAsset }: Pick<VideoDownloadCandidate, "videoAsset">) =>
  videoAsset?.status === "Ready" && videoAsset.staticRenditionStatus === "Ready";

export const videoDownloadAvailable = (candidate: VideoDownloadCandidate) =>
  candidate.bucket !== MUX_BUCKET || renditionReady(candidate);

export const chooseVideoDownloadSource = Effect.fn("assets.chooseVideoDownloadSource")(function* ({
  asset,
  maxBytes,
}: ChooseVideoDownloadSourceOptions) {
  const videoMedia = yield* VideoMedia;

  const durationMs = asset.videoAsset?.durationMs ?? null;
  const hasUploadCopy = asset.bucket !== MUX_BUCKET;

  const readUploadCopy = (unavailable: VideoDownloadError) =>
    Effect.gen(function* () {
      if (!hasUploadCopy) return yield* unavailable;
      if (asset.fileSize > maxBytes) {
        return yield* new VideoDownloadError({
          reason: "TooLarge",
          message: "The original video exceeds the size limit.",
        });
      }

      const bytes = yield* readUploadBytes(asset);

      return { source: "r2" as const, bytes, durationMs, fileName: asset.fileName };
    });

  const playbackId = renditionReady(asset) ? (asset.videoAsset?.playbackId ?? null) : null;

  yield* Effect.annotateCurrentSpan({
    "video.rendition_ready": playbackId !== null,
    "video.has_upload_copy": hasUploadCopy,
  });

  if (playbackId === null) {
    return yield* readUploadCopy(renditionUnavailable(asset));
  }

  return yield* videoMedia.fetchRendition({ playbackId, maxBytes }).pipe(
    Effect.map((bytes) => ({
      source: "mux" as const,
      bytes,
      durationMs,
      fileName: mp4FileName(asset.fileName),
    })),
    Effect.catchTag("VideoMediaError", (error) =>
      readUploadCopy(
        error.reason === "TooLarge"
          ? new VideoDownloadError({
              reason: "TooLarge",
              message: "The processed video exceeds the size limit.",
            })
          : new VideoDownloadError({
              reason: "Unavailable",
              message: "The processed video could not be fetched.",
            }),
      ),
    ),
  );
});
