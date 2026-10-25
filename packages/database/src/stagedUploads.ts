import { Duration, Schema } from "effect";

export const STAGED_UPLOADS_MAX = 20;

export const STAGED_MESSAGE_SWEEP_AGE = Duration.hours(24);

export const STAGED_UPLOAD_MAX_PEAKS = 64;

export const StagedUploadKindSchema = Schema.Literal("image", "video", "file", "voice");

export const StagedUploadSchema = Schema.Struct({
  localId: Schema.NonEmptyString,
  deviceId: Schema.NonEmptyString,
  kind: StagedUploadKindSchema,
  fileName: Schema.String,
  mimeType: Schema.String,
  size: Schema.Int.pipe(Schema.nonNegative()),
  durationMs: Schema.optional(Schema.Int.pipe(Schema.nonNegative())),
  peaks: Schema.optional(
    Schema.Array(Schema.Number.pipe(Schema.between(0, 1))).pipe(
      Schema.maxItems(STAGED_UPLOAD_MAX_PEAKS),
    ),
  ),
  failed: Schema.optional(Schema.Boolean),
});

export const StagedUploadsSchema = Schema.Array(StagedUploadSchema).pipe(
  Schema.maxItems(STAGED_UPLOADS_MAX),
);

export const StagedFailedLocalIdsSchema = Schema.Array(Schema.NonEmptyString).pipe(
  Schema.maxItems(STAGED_UPLOADS_MAX),
);

export type StagedUploadKind = typeof StagedUploadKindSchema.Type;

export type StagedUpload = typeof StagedUploadSchema.Type;

export type StagedUploads = typeof StagedUploadsSchema.Type;
