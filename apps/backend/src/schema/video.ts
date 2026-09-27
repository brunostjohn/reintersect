import { Cuid2Schema } from "@reintersect/effect/schema";
import { Schema } from "effect";

export const VideoAssetStatusSchema = Schema.Literal("Uploading", "Preparing", "Ready", "Errored");

export type VideoAssetStatus = typeof VideoAssetStatusSchema.Type;

export const VideoTranscriptStatusSchema = Schema.Literal("None", "Pending", "Ready", "Failed");

export type VideoTranscriptStatus = typeof VideoTranscriptStatusSchema.Type;

export const FileUploadIdPath = Schema.Struct({ fileUploadId: Cuid2Schema });

export const VIDEO_FILE_NAME_MAX_LENGTH = 255;

export const VIDEO_MIME_TYPE_MAX_LENGTH = 255;

export const CreateVideoUploadPayload = Schema.Struct({
  fileName: Schema.Trim.pipe(Schema.minLength(1), Schema.maxLength(VIDEO_FILE_NAME_MAX_LENGTH)),
  mimeType: Schema.Trim.pipe(Schema.minLength(1), Schema.maxLength(VIDEO_MIME_TYPE_MAX_LENGTH)),
  fileSize: Schema.Int.pipe(Schema.positive()),
});

export const CreatedVideoUploadSchema = Schema.Struct({
  fileUploadId: Schema.String,
  uploadId: Schema.String,
  uploadUrl: Schema.String,
});

export type CreatedVideoUpload = typeof CreatedVideoUploadSchema.Type;

export const CompletedVideoUploadSchema = Schema.Struct({
  fileUploadId: Schema.String,
  status: VideoAssetStatusSchema,
});

export type CompletedVideoUpload = typeof CompletedVideoUploadSchema.Type;

export const VideoPlaybackSchema = Schema.Struct({
  status: VideoAssetStatusSchema,
  playbackId: Schema.NullOr(Schema.String),
  tokens: Schema.NullOr(
    Schema.Struct({
      playback: Schema.String,
      thumbnail: Schema.String,
      storyboard: Schema.String,
    }),
  ),
  expiresAt: Schema.NullOr(Schema.Number),
  durationMs: Schema.NullOr(Schema.Number),
  aspectRatio: Schema.NullOr(Schema.String),
});

export type VideoPlayback = typeof VideoPlaybackSchema.Type;

export const VideoTranscriptSchema = Schema.Struct({
  transcriptStatus: VideoTranscriptStatusSchema,
  cues: Schema.Array(
    Schema.Struct({
      seq: Schema.Number,
      startMs: Schema.Number,
      endMs: Schema.Number,
      text: Schema.String,
    }),
  ),
});

export type VideoTranscript = typeof VideoTranscriptSchema.Type;

export const VideoThumbnailQuerySchema = Schema.Struct({
  time: Schema.optional(Schema.NumberFromString),
  width: Schema.optional(Schema.Literal("160", "320", "640")),
  redirect: Schema.optional(Schema.Literal("false")),
});
