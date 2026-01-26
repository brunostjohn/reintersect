import { Data } from "effect";

export class InvalidArgumentException extends Data.TaggedError("InvalidArgumentException")<{
  readonly message: string;
  readonly argumentName: string;
}> {}

export class AlreadyExistsException extends Data.TaggedError("AlreadyExistsException")<{
  readonly message: string;
  readonly entityName: string;
}> {}

export class NotAllowedException extends Data.TaggedError("NotAllowedException")<{
  readonly message: string;
}> {}

export class NoActionsOnYourselfException extends Data.TaggedError("NoActionsOnYourselfException")<{
  readonly message: string;
}> {}

export class InternalServerError extends Data.TaggedError("InternalServerError")<{
  readonly message: string;
  readonly cause?: unknown;
}> {}
