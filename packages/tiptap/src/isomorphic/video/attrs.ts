import type { JSONContent } from "@tiptap/core";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { Schema } from "effect";

export { MAX_VIDEO_UPLOAD_BYTES } from "@reintersect/effect/schema/videoMoments";

export const VIDEO_MAX_WIDTH = 720;
export const VIDEO_MAX_HEIGHT = 540;
export const VIDEO_TRANSCRIPT_ROW_HEIGHT = 36;
export const DEFAULT_VIDEO_ASPECT_RATIO = 16 / 9;

const MAX_VIDEO_TITLE_LENGTH = 512;
const MAX_VIDEO_MOMENT_LABEL_LENGTH = 200;
const MAX_VIDEO_MOMENT_TIME_MS = 86_400_000;
const ASPECT_RATIO_PATTERN = /^(\d+):(\d+)$/;
const FILE_EXTENSION_PATTERN = /\.[a-z0-9]{2,5}$/i;

const NonNegativeIntSchema = Schema.Int.pipe(Schema.nonNegative());

export const VideoAttrsSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  title: Schema.String.pipe(Schema.maxLength(MAX_VIDEO_TITLE_LENGTH)),
  size: NonNegativeIntSchema,
  type: Schema.String.pipe(Schema.startsWith("video/")),
  durationMs: Schema.NullOr(NonNegativeIntSchema),
  aspectRatio: Schema.NullOr(Schema.String.pipe(Schema.pattern(ASPECT_RATIO_PATTERN))),
});

export const VideoMomentAttrsSchema = Schema.Struct({
  assetId: Schema.NonEmptyString,
  timeMs: Schema.Int.pipe(Schema.between(0, MAX_VIDEO_MOMENT_TIME_MS)),
  label: Schema.String.pipe(Schema.maxLength(MAX_VIDEO_MOMENT_LABEL_LENGTH)),
});

export type VideoAttrs = typeof VideoAttrsSchema.Type;
export type VideoMomentAttrs = typeof VideoMomentAttrsSchema.Type;

export const videoText = ({ title, durationMs }: VideoAttrs) =>
  durationMs === null ? `▶ ${title}` : `▶ ${title} (${formatVideoTimestamp(durationMs)})`;

export const videoMomentLabel = (title: string) => {
  const trimmed = title.trim();
  const label = trimmed.replace(FILE_EXTENSION_PATTERN, "").trim();

  return label === "" ? trimmed : label;
};

export const videoMomentText = ({ timeMs, label }: VideoMomentAttrs) =>
  `▶ ${formatVideoTimestamp(timeMs)} ${label}`;

export const parseAspectRatio = (value: string | null) => {
  const [, width, height] = value?.match(ASPECT_RATIO_PATTERN) ?? [];
  const ratio = Number(width) / Number(height);

  return Number.isFinite(ratio) && ratio > 0 ? ratio : DEFAULT_VIDEO_ASPECT_RATIO;
};

export const makeVideoMomentNode = (attrs: VideoMomentAttrs): JSONContent => ({
  type: "videoMoment",
  attrs: Schema.decodeUnknownSync(VideoMomentAttrsSchema)(attrs),
});
