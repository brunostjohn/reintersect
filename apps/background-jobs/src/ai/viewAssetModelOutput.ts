import type { ToolResultOutput } from "@ai-sdk/provider-utils";
import type { Tool } from "@effect/ai";
import type { ViewAsset } from "#ai/tools/viewAsset";
import { formatVideoTimestamp } from "@reintersect/effect/schema";
import { Array, Effect, Either, Option, Schema } from "effect";
import { rangePageImages } from "#ai/assetPageImages";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { nativeTooLargeNote } from "#ai/tools/viewAssetText";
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
  readonly inputModalities: ReadonlyArray<string>;
  readonly input: Tool.Parameters<typeof ViewAsset>;
  readonly output: ViewAssetOutput;
}

const jsonOutput = (value: ViewAssetOutput) =>
  ({ type: "json" as const, value }) satisfies ToolResultOutput;

const nativeOutput = Effect.fn("ai.viewAssetModelOutput.native")(function* ({
  codingEnabled,
  input,
  output,
}: ViewAssetModelOutputOptions) {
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
    return jsonOutput({
      ...output,
      delivery: "unsupported",
      note: nativeTooLargeNote(codingEnabled),
    });
  }

  return nativeFileContent({ json: output, mediaType, filename: asset.fileName, data: bytes });
});

const pagesPhrase = (kind: string, pages: ReadonlyArray<number>) =>
  `${kind}${pages.length === 1 ? "" : "s"} ${pages.join(", ")}`;

interface PageImagesOutputOptions {
  readonly input: Tool.Parameters<typeof ViewAsset>;
  readonly output: ViewAssetOutput;
  readonly range: NonNullable<ViewAssetOutput["range"]>;
}

const pageImagesOutput = Effect.fn("ai.viewAssetModelOutput.pageImages")(function* ({
  input,
  output,
  range,
}: PageImagesOutputOptions) {
  const asset = yield* loadAccessibleAsset(input.assetId);

  const { failed, images, more } = yield* withSafeToolFailure(
    rangePageImages({ asset, from: range.from, to: range.to }),
  );
  if (images.length === 0 && failed.length === 0) return jsonOutput(output);

  const notes = Array.filter(
    [
      output.note ?? "",
      images.length > 0
        ? `Images of ${pagesPhrase(
            range.kind,
            Array.map(images, ({ page }) => page),
          )} follow, since they are mostly figures.`
        : "",
      failed.length > 0
        ? `No image could be rendered for ${pagesPhrase(range.kind, failed)}; RenderAssetPage can try again.`
        : "",
      more
        ? `More ${range.kind}s in this range have figures; RenderAssetPage shows any one of them.`
        : "",
    ],
    (note) => note.length > 0,
  );

  return nativeFilesContent({
    json: { ...output, note: notes.join(" ") },
    files: Array.map(images, ({ bytes, mediaType, page }) => ({
      mediaType,
      filename: `${asset.fileName} ${range.kind} ${page}.jpg`,
      data: bytes,
    })),
  });
});

const failureOutput = (error: typeof ViewAssetModelOutputFailure.Type) =>
  Schema.encode(ViewAssetModelOutputFailure)(error).pipe(
    Effect.map(
      (value) =>
        ({
          type: "error-text" as const,
          value: JSON.stringify({ error: value }),
        }) satisfies ToolResultOutput,
    ),
    Effect.orDie,
  );

export const viewAssetModelOutput = Effect.fn("ai.viewAssetModelOutput")(function* (
  options: ViewAssetModelOutputOptions,
) {
  const { input, inputModalities, output } = options;
  const { range } = output;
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
  if (output.delivery === "native") {
    return yield* nativeOutput(options).pipe(
      Effect.catchTags({
        AssetNotFoundError: failureOutput,
        ToolExecutionFailedError: failureOutput,
      }),
    );
  }
  if (
    output.delivery !== "text" ||
    range === undefined ||
    (range.kind !== "page" && range.kind !== "slide") ||
    !inputModalities.includes("image")
  ) {
    return jsonOutput(output);
  }

  return yield* pageImagesOutput({ ...options, range }).pipe(
    Effect.catchTags({
      ToolExecutionFailedError: () => Effect.succeed(jsonOutput(output)),
      AssetNotFoundError: failureOutput,
    }),
  );
});
