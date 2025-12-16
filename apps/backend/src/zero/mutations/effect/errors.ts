import { Data } from "effect";

export class InvalidArgumentException extends Data.TaggedError("InvalidArgumentException")<{
  readonly message: string;
  readonly argumentName: string;
}> {}
