import type { ToolResultOutput } from "@ai-sdk/provider-utils";
import type { Tool } from "@effect/ai";
import { formatVideoTimestamp } from "@reintersect/effect/schema";
import { Array, Effect, Either, Option, Schema } from "effect";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { nativeTooLargeNote, type ViewAsset } from "#ai/tools/viewAsset";
import { AssetNotFoundError, loadAccessibleAsset } from "#assets/accessibleAsset";
import { readModelInputImage } from "#assets/modelInputImage";
import { readUploadBytes } from "#assets/readUploadBytes";
import { VIDEO_KEYFRAME_WIDTH } from "#assets/videoFrames";
import { VideoMedia } from "#services/videoMedia";
import {
  MAX_NATIVE_TOOL_FILE_BYTES,
  nativeFileContent,
  nativeFilesContent,
} from "./nativeFileOutput";

const ViewAssetModelOutputFailure = Schema.Union(AssetNotFoundError, ToolExecutionFailedError);

type ViewAssetOutput = Tool.SuccessEncoded<typeof ViewAsset>;

const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1000;

const frameFilename = (timeMs: number) => {
  const totalSeconds = Math.floor(timeMs / MS_PER_SECOND);
  const seconds = String(totalSeconds % SECONDS_PER_MINUTE).padStart(2, "0");

  return `frame-${Math.floor(totalSeconds / SECONDS_PER_MINUTE)}m${seconds}s.jpg`;
};

const timestampList = (times: ReadonlyArray<number>) =>
  Array.map(times, formatVideoTimestamp).join(", ");

interface VideoOutputOptions {
  readonly output: ViewAssetOutput;
  readonly video: NonNullable<ViewAssetOutput["video"]>;
}

const withoutFrames = ({ output, video }: VideoOutputOptions) =>
  ({
    type: "json" as const,
    value: {
      ...output,
      video: { ...video, keyframeTimesMs: [] },
      note:
        video.transcript === "ready"
          ? "Frames could not be loaded; transcript only."
          : "Frames could not be loaded.",
    },
  }) satisfies ToolResultOutput;

interface VideoFramesOutputOptions extends VideoOutputOptions {
  readonly assetId: string;
}

const videoFramesOutput = Effect.fn("ai.viewAssetModelOutput.videoFrames")(function* ({
  assetId,
  output,
  video,
}: VideoFramesOutputOptions) {
  const videoMedia = yield* VideoMedia;

  const asset = yield* loadAccessibleAsset(assetId);
  const playbackId = Option.fromNullable(asset.videoAsset?.playbackId);
  const frames = yield* Effect.forEach(
    video.keyframeTimesMs,
    (timeMs) =>
      Option.match(playbackId, {
        onNone: () => Effect.succeed(Option.none<Uint8Array>()),
        onSome: (id) =>
          videoMedia.fetchFrame({ playbackId: id, timeMs, width: VIDEO_KEYFRAME_WIDTH }).pipe(
            Effect.map((bytes) => Option.some<Uint8Array>(bytes)),
            Effect.catchTag("VideoMediaError", () =>
              Effect.logWarning("Video frame unavailable", { fileUploadId: asset.id, timeMs }).pipe(
                Effect.as(Option.none<Uint8Array>()),
              ),
            ),
          ),
      }).pipe(Effect.map((frame) => ({ timeMs, frame }))),
    { concurrency: "unbounded" },
  );
  const [missing, loaded] = Array.partitionMap(frames, ({ timeMs, frame }) =>
    Option.match(frame, {
      onNone: () => Either.left(timeMs),
      onSome: (data) => Either.right({ timeMs, data }),
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "video.frames_loaded": loaded.length,
    "video.frames_missing": missing.length,
  });

  if (!Array.isNonEmptyReadonlyArray(loaded)) return withoutFrames({ output, video });

  const loadedTimesMs = Array.map(loaded, ({ timeMs }) => timeMs);
  const failures = Array.isNonEmptyReadonlyArray(missing)
    ? ` Frames at ${timestampList(missing)} could not be loaded.`
    : "";

  return nativeFilesContent({
    json: {
      ...output,
      video: { ...video, keyframeTimesMs: loadedTimesMs },
      note: `Frames attached at ${timestampList(loadedTimesMs)}.${failures}`,
    },
    files: Array.map(loaded, ({ timeMs, data }) => ({
      mediaType: "image/jpeg",
      filename: frameFilename(timeMs),
      data,
    })),
  });
});

interface ViewAssetModelOutputOptions {
  readonly codingEnabled: boolean;
  readonly input: Tool.Parameters<typeof ViewAsset>;
  readonly output: Tool.SuccessEncoded<typeof ViewAsset>;
}

export const viewAssetModelOutput = Effect.fn("ai.viewAssetModelOutput")(function* ({
  codingEnabled,
  input,
  output,
}: ViewAssetModelOutputOptions) {
  const json = { type: "json" as const, value: output } satisfies ToolResultOutput;

  const framesVideo = Option.fromNullable(output.video).pipe(
    Option.filter(
      (video) => output.delivery === "text" && Array.isNonEmptyReadonlyArray(video.keyframeTimesMs),
    ),
  );

  if (Option.isSome(framesVideo)) {
    const video = framesVideo.value;

    return yield* videoFramesOutput({ assetId: input.assetId, output, video }).pipe(
      Effect.catchTags({
        AssetNotFoundError: () => Effect.succeed(withoutFrames({ output, video })),
        ToolExecutionFailedError: () => Effect.succeed(withoutFrames({ output, video })),
      }),
    );
  }
  if (output.delivery !== "native") return json;

  return yield* Effect.gen(function* () {
    const asset = yield* loadAccessibleAsset(input.assetId);

    const { bytes, mediaType } = yield* withSafeToolFailure(
      Effect.if(asset.mimeType.startsWith("image/"), {
        onTrue: () => readModelInputImage({ orgId: asset.member.organizationId, file: asset }),
        onFalse: () =>
          readUploadBytes(asset).pipe(
            Effect.map((data) => ({ bytes: data, mediaType: asset.mimeType })),
          ),
      }),
    );
    if (bytes.byteLength > MAX_NATIVE_TOOL_FILE_BYTES) {
      return {
        type: "json" as const,
        value: {
          ...output,
          delivery: "unsupported" as const,
          note: nativeTooLargeNote(codingEnabled),
        },
      } satisfies ToolResultOutput;
    }

    return nativeFileContent({
      json: output,
      mediaType,
      filename: asset.fileName,
      data: bytes,
    });
  }).pipe(
    Effect.catchAll((error) =>
      Schema.encode(ViewAssetModelOutputFailure)(error).pipe(
        Effect.map(
          (value) =>
            ({
              type: "error-text" as const,
              value: JSON.stringify({ error: value }),
            }) satisfies ToolResultOutput,
        ),
        Effect.orDie,
      ),
    ),
  );
});
