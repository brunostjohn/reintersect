import { Option, Schema } from "effect";

export const MAX_VIDEO_UPLOAD_BYTES = 2_000_000_000;

export const VIDEO_MOMENT_PARAM = "video";
export const VIDEO_TIME_PARAM = "t";

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;

export const videoMomentBucketMs = (timeMs: number) =>
  Math.floor(timeMs / MS_PER_SECOND) * MS_PER_SECOND;

const padTimeUnit = (value: number) => String(value).padStart(2, "0");

export const formatVideoTimestamp = (ms: number) => {
  const totalSeconds = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / MS_PER_SECOND) : 0;
  const hours = Math.floor(totalSeconds / SECONDS_PER_HOUR);
  const minutes = Math.floor((totalSeconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const seconds = totalSeconds % SECONDS_PER_MINUTE;

  return hours > 0
    ? `${hours}:${padTimeUnit(minutes)}:${padTimeUnit(seconds)}`
    : `${minutes}:${padTimeUnit(seconds)}`;
};

export interface VideoMomentSearch {
  readonly fileUploadId: string;
  readonly timeMs: number;
}

export const videoMomentSearch = ({ fileUploadId, timeMs }: VideoMomentSearch) => {
  const seconds = Math.max(0, Math.floor(timeMs / MS_PER_SECOND));
  const params = new URLSearchParams({
    [VIDEO_MOMENT_PARAM]: fileUploadId,
    [VIDEO_TIME_PARAM]: String(seconds),
  });

  return `?${params}`;
};

const VideoMomentParams = Schema.Struct({
  [VIDEO_MOMENT_PARAM]: Schema.NonEmptyTrimmedString,
  [VIDEO_TIME_PARAM]: Schema.NumberFromString.pipe(Schema.finite(), Schema.nonNegative()),
});

export const parseVideoMomentSearch = (search: URLSearchParams) =>
  Schema.decodeUnknownOption(VideoMomentParams)({
    [VIDEO_MOMENT_PARAM]: search.get(VIDEO_MOMENT_PARAM),
    [VIDEO_TIME_PARAM]: search.get(VIDEO_TIME_PARAM),
  }).pipe(
    Option.map(
      (params): VideoMomentSearch => ({
        fileUploadId: params[VIDEO_MOMENT_PARAM],
        timeMs: params[VIDEO_TIME_PARAM] * MS_PER_SECOND,
      }),
    ),
  );

export const stripVideoMomentSearch = (search: URLSearchParams) => {
  const stripped = new URLSearchParams(search);

  stripped.delete(VIDEO_MOMENT_PARAM);
  stripped.delete(VIDEO_TIME_PARAM);

  return stripped;
};
