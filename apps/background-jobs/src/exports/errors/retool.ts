import { Schema } from "effect";

export class RetoolListenError extends Schema.TaggedError<RetoolListenError>("RetoolListenError")(
  "RetoolListenError",
  {
    originalError: Schema.optional(Schema.Unknown),
  },
) {}

export class RetoolExecuteFunctionError extends Schema.TaggedError<RetoolExecuteFunctionError>(
  "RetoolExecuteFunctionError",
)("RetoolExecuteFunctionError", {
  originalError: Schema.optional(Schema.Unknown),
}) {}

export class RetoolRegisterError extends Schema.TaggedError<RetoolRegisterError>(
  "RetoolRegisterError",
)("RetoolRegisterError", {
  originalError: Schema.optional(Schema.Unknown),
}) {}

export class RetoolError extends Schema.TaggedError<RetoolError>("RetoolError")("RetoolError", {
  originalError: Schema.optional(Schema.Unknown),
}) {}
