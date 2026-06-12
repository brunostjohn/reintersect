import { Schema } from "effect";

export class InvalidArgumentException extends Schema.TaggedError<InvalidArgumentException>(
  "InvalidArgumentException",
)("InvalidArgumentException", {
  message: Schema.String,
  argumentName: Schema.String,
}) {}

export class AlreadyExistsException extends Schema.TaggedError<AlreadyExistsException>(
  "AlreadyExistsException",
)("AlreadyExistsException", {
  message: Schema.String,
  entityName: Schema.String,
}) {}

export class NotAllowedException extends Schema.TaggedError<NotAllowedException>(
  "NotAllowedException",
)("NotAllowedException", {
  message: Schema.String,
}) {}

export class NoActionsOnYourselfException extends Schema.TaggedError<NoActionsOnYourselfException>(
  "NoActionsOnYourselfException",
)("NoActionsOnYourselfException", {
  message: Schema.String,
}) {}

export class InternalServerError extends Schema.TaggedError<InternalServerError>(
  "InternalServerError",
)("InternalServerError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Unknown),
}) {}
