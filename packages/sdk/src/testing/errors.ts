import { Schema } from "effect";

export class ReintersectTestDeliveryError extends Schema.TaggedError<ReintersectTestDeliveryError>()(
  "ReintersectTestDeliveryError",
  {
    message: Schema.String,
    deliveryType: Schema.String,
    status: Schema.Number,
    code: Schema.String,
    issues: Schema.optional(Schema.Array(Schema.String)),
  },
) {}

export class ReintersectTestTreeInvalidError extends Schema.TaggedError<ReintersectTestTreeInvalidError>()(
  "ReintersectTestTreeInvalidError",
  { message: Schema.String, issues: Schema.Array(Schema.String) },
) {}

export class ReintersectTestBlockMissingError extends Schema.TaggedError<ReintersectTestBlockMissingError>()(
  "ReintersectTestBlockMissingError",
  { message: Schema.String, blockId: Schema.String },
) {}

export class ReintersectTestBlockFinalError extends Schema.TaggedError<ReintersectTestBlockFinalError>()(
  "ReintersectTestBlockFinalError",
  { message: Schema.String, blockId: Schema.String },
) {}

export class ReintersectTestControlMissingError extends Schema.TaggedError<ReintersectTestControlMissingError>()(
  "ReintersectTestControlMissingError",
  { message: Schema.String, label: Schema.String },
) {}

export class ReintersectTestInputInvalidError extends Schema.TaggedError<ReintersectTestInputInvalidError>()(
  "ReintersectTestInputInvalidError",
  { message: Schema.String, input: Schema.String },
) {}

export class ReintersectTestReferenceUnmatchedError extends Schema.TaggedError<ReintersectTestReferenceUnmatchedError>()(
  "ReintersectTestReferenceUnmatchedError",
  { message: Schema.String, url: Schema.String },
) {}

export class ReintersectTestPushMissingError extends Schema.TaggedError<ReintersectTestPushMissingError>()(
  "ReintersectTestPushMissingError",
  { message: Schema.String, operation: Schema.String },
) {}

export type ReintersectTestDeliveryFailure =
  | ReintersectTestDeliveryError
  | ReintersectTestTreeInvalidError;

export type ReintersectTestBlockFailure =
  | ReintersectTestDeliveryFailure
  | ReintersectTestBlockMissingError
  | ReintersectTestBlockFinalError;

export class ReintersectTestReopenRefusedError extends Schema.TaggedError<ReintersectTestReopenRefusedError>()(
  "ReintersectTestReopenRefusedError",
  { message: Schema.String, blockId: Schema.String },
) {}

export class ReintersectTestProgressionError extends Schema.TaggedError<ReintersectTestProgressionError>()(
  "ReintersectTestProgressionError",
  {
    message: Schema.String,
    interactionToken: Schema.String,
    answers: Schema.Number,
    final: Schema.Boolean,
  },
) {}
