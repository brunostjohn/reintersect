import { Schema } from "effect";

export class RedisGenericCause extends Schema.TaggedError<RedisGenericCause>("RedisGenericCause")(
  "RedisGenericCause",
  {
    originalError: Schema.optional(Schema.Unknown),
    message: Schema.String,
  },
) {}

export class RedisGetCause extends Schema.TaggedError<RedisGetCause>("RedisGetCause")(
  "RedisGetCause",
  {
    originalError: Schema.optional(Schema.Unknown),
    message: Schema.String,
  },
) {}

export class RedisSubscribeCause extends Schema.TaggedError<RedisSubscribeCause>(
  "RedisSubscribeCause",
)("RedisSubscribeCause", {
  originalError: Schema.optional(Schema.Unknown),
  message: Schema.String,
}) {}

export class RedisPublishCause extends Schema.TaggedError<RedisPublishCause>("RedisPublishCause")(
  "RedisPublishCause",
  {
    originalError: Schema.optional(Schema.Unknown),
    message: Schema.String,
  },
) {}

export class RedisPublishAllCause extends Schema.TaggedError<RedisPublishAllCause>(
  "RedisPublishAllCause",
)("RedisPublishAllCause", {
  originalError: Schema.optional(Schema.Unknown),
  message: Schema.String,
}) {}

export class RedisSetCause extends Schema.TaggedError<RedisSetCause>("RedisSetCause")(
  "RedisSetCause",
  {
    originalError: Schema.optional(Schema.Unknown),
    message: Schema.String,
  },
) {}

export class RedisDeleteCause extends Schema.TaggedError<RedisDeleteCause>("RedisDeleteCause")(
  "RedisDeleteCause",
  {
    originalError: Schema.optional(Schema.Unknown),
    message: Schema.String,
  },
) {}

export class RedisPingCause extends Schema.TaggedError<RedisPingCause>("RedisPingCause")(
  "RedisPingCause",
  {
    originalError: Schema.optional(Schema.Unknown),
    message: Schema.String,
  },
) {}

export class RedisHasCause extends Schema.TaggedError<RedisHasCause>("RedisHasCause")(
  "RedisHasCause",
  {
    originalError: Schema.optional(Schema.Unknown),
    message: Schema.String,
  },
) {}

export type RedisCause =
  | RedisGetCause
  | RedisSubscribeCause
  | RedisPublishCause
  | RedisPublishAllCause
  | RedisSetCause
  | RedisDeleteCause
  | RedisPingCause
  | RedisGenericCause
  | RedisHasCause;
export const RedisCause = Schema.Union(
  RedisGetCause,
  RedisSubscribeCause,
  RedisPublishCause,
  RedisPublishAllCause,
  RedisSetCause,
  RedisDeleteCause,
  RedisPingCause,
  RedisGenericCause,
  RedisHasCause,
);

export class RedisError extends Schema.TaggedError<RedisError>("RedisError")("RedisError", {
  cause: RedisCause,
}) {}
