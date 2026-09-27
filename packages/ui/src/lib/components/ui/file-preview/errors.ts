import type { FilePreviewFailureReason } from "./types.ts";
import { Match, Schema } from "effect";

export class FilePreviewFetchError extends Schema.TaggedError<FilePreviewFetchError>()(
  "FilePreviewFetchError",
  {
    stage: Schema.Literal("presign", "object"),
    status: Schema.optional(Schema.Number),
  },
) {}

export class FilePreviewTooLargeError extends Schema.TaggedError<FilePreviewTooLargeError>()(
  "FilePreviewTooLargeError",
  { size: Schema.Number },
) {}

export class FilePreviewDecodeError extends Schema.TaggedError<FilePreviewDecodeError>()(
  "FilePreviewDecodeError",
  {},
) {}

export class FilePreviewRenderError extends Schema.TaggedError<FilePreviewRenderError>()(
  "FilePreviewRenderError",
  {},
) {}

export class FilePreviewLibraryLoadError extends Schema.TaggedError<FilePreviewLibraryLoadError>()(
  "FilePreviewLibraryLoadError",
  { library: Schema.String },
) {}

export class FilePreviewWorkerError extends Schema.TaggedError<FilePreviewWorkerError>()(
  "FilePreviewWorkerError",
  {},
) {}

export type FilePreviewError =
  | FilePreviewFetchError
  | FilePreviewTooLargeError
  | FilePreviewDecodeError
  | FilePreviewRenderError
  | FilePreviewLibraryLoadError
  | FilePreviewWorkerError;

export const failureReason = (error: FilePreviewError) =>
  Match.value(error).pipe(
    Match.tags({
      FilePreviewFetchError: (): FilePreviewFailureReason => "fetch",
      FilePreviewTooLargeError: (): FilePreviewFailureReason => "fetch",
      FilePreviewDecodeError: (): FilePreviewFailureReason => "decode",
      FilePreviewRenderError: (): FilePreviewFailureReason => "render",
      FilePreviewLibraryLoadError: (): FilePreviewFailureReason => "library_load",
      FilePreviewWorkerError: (): FilePreviewFailureReason => "worker",
    }),
    Match.exhaustive,
  );
