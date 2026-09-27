import type { AccessibleAsset } from "#assets/accessibleAsset";
import { Array, Effect, Option, Order, pipe, Schema } from "effect";
import { withSafeToolFailure } from "#ai/tools/lib";
import { loadVideoTranscriptCues, transcriptViewStatus, videoViewStatus } from "#assets/videoAsset";
import { videoDownloadAvailable } from "#assets/videoDownloadSource";
import { keyframeTimes, VIDEO_KEYFRAME_MAX } from "#assets/videoFrames";
import {
  EMPTY_RANGE_NOTE,
  renderTranscriptLines,
  transcriptTruncationFooter,
  VIDEO_TRANSCRIPT_MAX_BYTES,
  videoViewHeader,
} from "#assets/videoTranscript";

const MS_PER_SECOND = 1000;

export const ViewAssetVideo = Schema.Struct({
  status: Schema.Literal("processing", "ready", "failed"),
  durationMs: Schema.optional(Schema.NonNegativeInt),
  transcript: Schema.Literal("ready", "processing", "unavailable"),
  fromMs: Schema.NonNegativeInt,
  toMs: Schema.optional(Schema.NonNegativeInt),
  transcriptTruncatedAtMs: Schema.optional(Schema.NonNegativeInt),
  keyframeTimesMs: Schema.Array(Schema.NonNegativeInt),
}).annotations({
  description:
    "Video details. text holds a timestamped transcript, not the video; still frames at keyframeTimesMs follow this result as images in the turn that opened it.",
});

interface AssetNoteOptions {
  readonly codingEnabled: boolean;
  readonly sandboxAction: string;
  readonly summary: string;
}

export const assetNote = ({ codingEnabled, sandboxAction, summary }: AssetNoteOptions) =>
  codingEnabled
    ? `${summary} Use DownloadAsset to ${sandboxAction}.`
    : `${summary} It cannot be inspected further in this conversation.`;

const ORIGINAL_FILE_ACTION = "inspect the original file in the sandbox";

export interface VideoAssetViewOptions {
  readonly asset: AccessibleAsset;
  readonly codingEnabled: boolean;
  readonly inputModalities: ReadonlyArray<string>;
  readonly fromSeconds: number | undefined;
  readonly toSeconds: number | undefined;
}

interface VideoRangeOptions {
  readonly durationMs: Option.Option<number>;
  readonly fromSeconds: number | undefined;
  readonly toSeconds: number | undefined;
}

const videoRange = ({ durationMs, fromSeconds, toSeconds }: VideoRangeOptions) => {
  const requestedFromMs = (fromSeconds ?? 0) * MS_PER_SECOND;
  const fromMs = Option.match(durationMs, {
    onNone: () => requestedFromMs,
    onSome: (ms) => Math.min(requestedFromMs, ms),
  });
  const requestedToMs = Option.fromNullable(toSeconds).pipe(
    Option.filter((seconds) => seconds > (fromSeconds ?? 0)),
    Option.map((seconds) => seconds * MS_PER_SECOND),
  );
  const toMs = pipe(
    Array.getSomes([requestedToMs, durationMs]),
    Array.match({
      onEmpty: () => Option.none<number>(),
      onNonEmpty: (bounds) => Option.some(Math.max(fromMs, Array.min(bounds, Order.number))),
    }),
  );
  const requested = fromSeconds !== undefined || Option.isSome(requestedToMs);

  return { fromMs, toMs, requested };
};

export const videoAssetView = Effect.fn("ai.ViewAsset.video")(function* ({
  asset,
  codingEnabled,
  inputModalities,
  fromSeconds,
  toSeconds,
}: VideoAssetViewOptions) {
  const { videoAsset } = asset;
  const downloadAvailable = codingEnabled && videoDownloadAvailable(asset);

  if (videoAsset === null) {
    yield* Effect.annotateCurrentSpan({ "asset.delivery": "unsupported", "video.status": "none" });

    return {
      delivery: "unsupported" as const,
      note: assetNote({
        codingEnabled: downloadAvailable,
        sandboxAction: ORIGINAL_FILE_ACTION,
        summary: "This video has not been processed for viewing.",
      }),
    };
  }

  const status = videoViewStatus(videoAsset);
  const transcript = transcriptViewStatus(videoAsset.transcriptStatus);
  const durationMs = Option.fromNullable(videoAsset.durationMs);
  const knownDuration = Option.match(durationMs, {
    onNone: () => ({}),
    onSome: (ms) => ({ durationMs: ms }),
  });

  yield* Effect.annotateCurrentSpan({ "video.status": status, "video.transcript": transcript });

  const emptyView = { ...knownDuration, transcript, fromMs: 0, toMs: 0, keyframeTimesMs: [] };

  if (status === "processing") {
    yield* Effect.annotateCurrentSpan("asset.delivery", "unsupported");

    return {
      delivery: "unsupported" as const,
      note: "This video is still processing. Try ViewAsset again in a minute.",
      video: { status, ...emptyView },
    };
  }
  if (status === "failed") {
    yield* Effect.annotateCurrentSpan("asset.delivery", "unsupported");

    return {
      delivery: "unsupported" as const,
      note: assetNote({
        codingEnabled: downloadAvailable,
        sandboxAction: ORIGINAL_FILE_ACTION,
        summary: "This video could not be processed.",
      }),
      video: { status, ...emptyView },
    };
  }

  const { fromMs, toMs, requested } = videoRange({ durationMs, fromSeconds, toSeconds });
  const keyframeTimesMs = Option.match(toMs, {
    onNone: () => [],
    onSome: (endMs) =>
      inputModalities.includes("image") && Option.isSome(durationMs)
        ? keyframeTimes({ fromMs, toMs: endMs, max: VIDEO_KEYFRAME_MAX })
        : [],
  });
  const cues = yield* Effect.if(transcript === "ready", {
    onTrue: () =>
      withSafeToolFailure(loadVideoTranscriptCues({ fileUploadId: asset.id, fromMs, toMs })),
    onFalse: () => Effect.succeed([]),
  });
  const lines = renderTranscriptLines({
    cues,
    fromMs,
    toMs: Option.getOrElse(toMs, () => Number.POSITIVE_INFINITY),
    maxBytes: VIDEO_TRANSCRIPT_MAX_BYTES,
  });
  const header = videoViewHeader({
    fileName: asset.fileName,
    assetId: asset.id,
    durationMs,
    transcript,
    framesFollow: Array.isNonEmptyReadonlyArray(keyframeTimesMs),
    downloadAvailable,
    range: requested ? Option.some({ fromMs, toMs }) : Option.none(),
  });
  const tail = Option.match(lines.truncatedAtMs, {
    onNone: () => (lines.text.length === 0 ? [EMPTY_RANGE_NOTE] : []),
    onSome: (truncatedAtMs) => [
      transcriptTruncationFooter({ truncatedAtMs, durationMs, downloadAvailable }),
    ],
  });
  const body = transcript === "ready" ? [lines.text, ...tail].filter((part) => part !== "") : [];

  yield* Effect.annotateCurrentSpan({
    "asset.delivery": "text",
    "video.keyframes_planned": keyframeTimesMs.length,
  });

  return {
    delivery: "text" as const,
    text: [header, body.join("\n")].filter((part) => part !== "").join("\n\n"),
    video: {
      status,
      ...knownDuration,
      transcript,
      fromMs,
      ...Option.match(toMs, { onNone: () => ({}), onSome: (endMs) => ({ toMs: endMs }) }),
      ...Option.match(lines.truncatedAtMs, {
        onNone: () => ({}),
        onSome: (transcriptTruncatedAtMs) => ({ transcriptTruncatedAtMs }),
      }),
      keyframeTimesMs,
    },
  };
});
