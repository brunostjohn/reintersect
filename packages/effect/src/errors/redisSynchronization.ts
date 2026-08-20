import { Schema } from "effect";

export class MutexLockAlreadyHeldError extends Schema.TaggedError<MutexLockAlreadyHeldError>()(
  "MutexLockAlreadyHeldError",
  {
    id: Schema.String,
    message: Schema.String,
  },
) {}

export class MutexLockNotOwnedError extends Schema.TaggedError<MutexLockNotOwnedError>()(
  "MutexLockNotOwnedError",
  {
    id: Schema.String,
    message: Schema.String,
  },
) {}
