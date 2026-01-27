import { Data } from "effect";

export class RetoolListenError extends Data.TaggedError("RetoolListenError")<{
  readonly originalError: unknown;
}> {}

export class RetoolExecuteFunctionError extends Data.TaggedError("RetoolExecuteFunctionError")<{
  readonly originalError: unknown;
}> {}

export class RetoolRegisterError extends Data.TaggedError("RetoolRegisterError")<{
  readonly originalError: unknown;
}> {}

export class RetoolError extends Data.TaggedError("RetoolError")<{
  readonly originalError: unknown;
}> {}
