import { Schema } from "effect";

export class MarkdownConvertError extends Schema.TaggedError<MarkdownConvertError>(
  "MarkdownConvertError",
)("MarkdownConvertError", {
  message: Schema.String,
  originalError: Schema.optional(Schema.Unknown),
}) {}

export class ConvertToTextError extends Schema.TaggedError<ConvertToTextError>(
  "ConvertToTextError",
)("ConvertToTextError", {
  message: Schema.String,
  originalError: Schema.optional(Schema.Unknown),
}) {}

export class SlugifyError extends Schema.TaggedError<SlugifyError>("SlugifyError")("SlugifyError", {
  message: Schema.String,
  originalError: Schema.optional(Schema.Unknown),
}) {}

export class AssertPostIdValidError extends Schema.TaggedError<AssertPostIdValidError>(
  "AssertPostIdValidError",
)("AssertPostIdValidError", {
  message: Schema.String,
}) {}

export class InvalidTiptapContentError extends Schema.TaggedError<InvalidTiptapContentError>(
  "InvalidTiptapContentError",
)("InvalidTiptapContentError", {
  message: Schema.String,
}) {}
