import { Schema } from "effect";

export class ZeroError extends Schema.TaggedError<ZeroError>("ZeroError")("ZeroError", {
  message: Schema.String,
  originalError: Schema.Unknown,
}) {}
