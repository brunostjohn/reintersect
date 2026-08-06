import { Schema } from "effect";

export class AssertionError extends Schema.TaggedError<AssertionError>()("AssertionError", {
  message: Schema.Option(Schema.String),
}) {}

export class IdError extends Schema.TaggedError<IdError>()("IdError", {
  message: Schema.optional(Schema.String),
}) {}
