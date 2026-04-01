import { Data } from "effect";

export class ZeroError extends Data.TaggedClass("ZeroError")<{
  readonly originalError: Error;
  readonly message: string;
}> {}
