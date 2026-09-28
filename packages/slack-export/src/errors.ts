import { Schema } from "effect";

export class ZipOpenError extends Schema.TaggedError<ZipOpenError>()("ZipOpenError", {
  message: Schema.String,
}) {}

export class ZipEntryReadError extends Schema.TaggedError<ZipEntryReadError>()(
  "ZipEntryReadError",
  {
    entryName: Schema.String,
    message: Schema.String,
  },
) {}

export class ZipEntryTooLargeError extends Schema.TaggedError<ZipEntryTooLargeError>()(
  "ZipEntryTooLargeError",
  {
    entryName: Schema.String,
    maxBytes: Schema.Number,
    sizeBytes: Schema.Number,
  },
) {}

export class ExportManifestMissingError extends Schema.TaggedError<ExportManifestMissingError>()(
  "ExportManifestMissingError",
  {
    message: Schema.String,
  },
) {}

export class ExportDecodeError extends Schema.TaggedError<ExportDecodeError>()(
  "ExportDecodeError",
  {
    entryName: Schema.String,
    message: Schema.String,
  },
) {}
