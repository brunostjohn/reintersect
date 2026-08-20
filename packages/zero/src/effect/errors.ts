import { Schema } from "effect";

export class InvalidArgumentException extends Schema.TaggedError<InvalidArgumentException>()(
  "InvalidArgumentException",
  {
    message: Schema.String,
    argumentName: Schema.String,
  },
) {}

export class AlreadyExistsException extends Schema.TaggedError<AlreadyExistsException>()(
  "AlreadyExistsException",
  {
    message: Schema.String,
    entityName: Schema.String,
  },
) {}

export class NotAllowedException extends Schema.TaggedError<NotAllowedException>()(
  "NotAllowedException",
  {
    message: Schema.String,
  },
) {}

export class NoActionsOnYourselfException extends Schema.TaggedError<NoActionsOnYourselfException>()(
  "NoActionsOnYourselfException",
  {
    message: Schema.String,
  },
) {}

export class GenerationInProgressException extends Schema.TaggedError<GenerationInProgressException>()(
  "GenerationInProgressException",
  {
    message: Schema.String,
  },
) {}

export class InternalServerError extends Schema.TaggedError<InternalServerError>()(
  "InternalServerError",
  {
    message: Schema.String,
    cause: Schema.optional(Schema.Unknown),
  },
) {}
