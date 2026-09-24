import { Schema } from "effect";

export class InvalidMemoryScopeError extends Schema.TaggedError<InvalidMemoryScopeError>()(
  "InvalidMemoryScopeError",
  {
    scopeKey: Schema.String,
    message: Schema.String,
  },
) {}

export class MemoryNotFoundError extends Schema.TaggedError<MemoryNotFoundError>()(
  "MemoryNotFoundError",
  {
    memoryId: Schema.String,
    message: Schema.String,
  },
) {}

export class MemoryAlreadyInScopeError extends Schema.TaggedError<MemoryAlreadyInScopeError>()(
  "MemoryAlreadyInScopeError",
  {
    existingMemoryId: Schema.String,
    memoryId: Schema.String,
    scopeKey: Schema.String,
    message: Schema.String,
  },
) {}

export class MemoryScopeForbiddenError extends Schema.TaggedError<MemoryScopeForbiddenError>()(
  "MemoryScopeForbiddenError",
  {
    scopeKey: Schema.String,
    memberId: Schema.String,
    message: Schema.String,
  },
) {}

export class MemoryCursorConflictError extends Schema.TaggedError<MemoryCursorConflictError>()(
  "MemoryCursorConflictError",
  {
    sourceId: Schema.String,
    message: Schema.String,
  },
) {}
