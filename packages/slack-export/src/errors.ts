import { Schema } from "effect";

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
