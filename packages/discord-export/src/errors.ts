import { Schema } from "effect";

export class DceExportDecodeError extends Schema.TaggedError<DceExportDecodeError>()(
  "DceExportDecodeError",
  {
    entryName: Schema.String,
    message: Schema.String,
  },
) {}

export class DceExportMissingError extends Schema.TaggedError<DceExportMissingError>()(
  "DceExportMissingError",
  {
    message: Schema.String,
  },
) {}

export class DceMarkdownRenderedError extends Schema.TaggedError<DceMarkdownRenderedError>()(
  "DceMarkdownRenderedError",
  {
    entryName: Schema.String,
    message: Schema.String,
  },
) {}
