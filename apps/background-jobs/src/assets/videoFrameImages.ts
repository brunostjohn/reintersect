import type { AccessibleAsset } from "./accessibleAsset";
import { Array, Effect, Option } from "effect";
import { VideoMedia } from "#services/videoMedia";
import { loadAccessibleAsset } from "./accessibleAsset";
import { videoViewStatus } from "./videoAsset";
import { keyframeTimes, VIDEO_KEYFRAME_WIDTH } from "./videoFrames";

export interface FetchVideoFramesOptions {
  readonly fileUploadId: string;
  readonly playbackId: Option.Option<string>;
  readonly timesMs: ReadonlyArray<number>;
}

export const fetchVideoFrames = Effect.fn("assets.fetchVideoFrames")(function* ({
  fileUploadId,
  playbackId,
  timesMs,
}: FetchVideoFramesOptions) {
  const videoMedia = yield* VideoMedia;

  return yield* Effect.forEach(
    timesMs,
    (timeMs) =>
      Option.match(playbackId, {
        onNone: () => Effect.succeed(Option.none<Uint8Array>()),
        onSome: (id) =>
          videoMedia.fetchFrame({ playbackId: id, timeMs, width: VIDEO_KEYFRAME_WIDTH }).pipe(
            Effect.map((bytes) => Option.some<Uint8Array>(bytes)),
            Effect.catchTag("VideoMediaError", () =>
              Effect.logWarning("Video frame unavailable", { fileUploadId, timeMs }).pipe(
                Effect.as(Option.none<Uint8Array>()),
              ),
            ),
          ),
      }).pipe(Effect.map((frame) => ({ timeMs, frame }))),
    { concurrency: "unbounded" },
  );
});

export interface VideoFrameImage {
  readonly assetId: string;
  readonly timeMs: number;
  readonly bytes: Uint8Array;
  readonly mediaType: "image/jpeg";
}

interface ReadyVideo {
  readonly asset: AccessibleAsset;
  readonly playbackId: string;
  readonly durationMs: number;
}

const leftOut = (assetId: string, reason: string) =>
  Effect.logWarning("Left a video's frames out of the model input", { assetId, reason }).pipe(
    Effect.as(Option.none<ReadyVideo>()),
  );

const readyVideo = (assetId: string) =>
  loadAccessibleAsset(assetId).pipe(
    Effect.map((asset) =>
      Option.fromNullable(asset.videoAsset).pipe(
        Option.filter((video) => videoViewStatus(video) === "ready"),
        Option.flatMap(({ playbackId, durationMs }) =>
          Option.all({
            playbackId: Option.fromNullable(playbackId),
            durationMs: Option.filter(Option.fromNullable(durationMs), (ms) => ms > 0),
          }),
        ),
        Option.map((ready) => ({ asset, ...ready })),
      ),
    ),
    Effect.catchTags({
      AssetNotFoundError: ({ _tag }) => leftOut(assetId, _tag),
      ToolExecutionFailedError: ({ _tag }) => leftOut(assetId, _tag),
    }),
  );

interface VideoKeyframesOptions {
  readonly video: ReadyVideo;
  readonly perVideo: number;
}

const videoKeyframes = ({
  video: { asset, playbackId, durationMs },
  perVideo,
}: VideoKeyframesOptions) =>
  fetchVideoFrames({
    fileUploadId: asset.id,
    playbackId: Option.some(playbackId),
    timesMs: keyframeTimes({ fromMs: 0, toMs: durationMs, max: perVideo }),
  }).pipe(
    Effect.map((frames) =>
      Array.filterMap(frames, ({ timeMs, frame }) =>
        Option.map(frame, (bytes) => ({
          assetId: asset.id,
          timeMs,
          bytes,
          mediaType: "image/jpeg" as const,
        })),
      ),
    ),
  );

export interface LoadVideoKeyframeImagesOptions {
  readonly assetIds: ReadonlyArray<string>;
  readonly perVideo: number;
  readonly limit: number;
}

export const loadVideoKeyframeImages = Effect.fn("assets.loadVideoKeyframeImages")(function* ({
  assetIds,
  perVideo,
  limit,
}: LoadVideoKeyframeImagesOptions) {
  const candidates = Array.dedupe(assetIds);

  if (limit <= 0 || perVideo <= 0) return Array.empty<VideoFrameImage>();

  const videos = yield* Effect.forEach(candidates, readyVideo, { concurrency: "unbounded" });
  const framed = Array.take(Array.getSomes(videos), Math.ceil(limit / perVideo));
  const frames = yield* Effect.forEach(framed, (video) => videoKeyframes({ video, perVideo }), {
    concurrency: "unbounded",
  });
  const images = Array.take(Array.flatten(frames), limit);

  yield* Effect.annotateCurrentSpan({
    "video_frames.candidates": candidates.length,
    "video_frames.ready": framed.length,
    "video_frames.loaded": images.length,
  });

  return images;
});
