import { Schema } from "effect";

export class RedisError extends Schema.TaggedError<RedisError>("RedisError")("RedisError", {
  message: Schema.String,
  originalError: Schema.optional(Schema.Unknown),
}) {}
