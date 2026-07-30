import { Option } from "effect";
import {
  RedisDeleteCause,
  RedisError,
  RedisGenericCause,
  RedisGetCause,
  RedisHasCause,
  RedisPingCause,
  RedisPublishAllCause,
  RedisPublishCause,
  RedisSetCause,
  RedisSubscribeCause,
} from "#errors/index";

const originalError = (error: unknown) => Option.some(error);

export const redisConnectionError = (message: string, error: unknown) =>
  new RedisError({
    cause: new RedisGenericCause({ message, originalError: originalError(error) }),
  });

export const redisDeleteError = (message: string, error: unknown) =>
  new RedisError({
    cause: new RedisDeleteCause({ message, originalError: originalError(error) }),
  });

export const redisGetError = (message: string, error: unknown) =>
  new RedisError({
    cause: new RedisGetCause({ message, originalError: originalError(error) }),
  });

export const redisHasError = (message: string, error: unknown) =>
  new RedisError({
    cause: new RedisHasCause({ message, originalError: originalError(error) }),
  });

export const redisPingError = (message: string, error: unknown) =>
  new RedisError({
    cause: new RedisPingCause({ message, originalError: originalError(error) }),
  });

export const redisPublishError = (message: string, error: unknown) =>
  new RedisError({
    cause: new RedisPublishCause({ message, originalError: originalError(error) }),
  });

export const redisPublishAllError = (message: string, error: unknown) =>
  new RedisError({
    cause: new RedisPublishAllCause({ message, originalError: originalError(error) }),
  });

export const redisSetError = (message: string, error: unknown) =>
  new RedisError({
    cause: new RedisSetCause({ message, originalError: originalError(error) }),
  });

export const redisSubscribeError = (message: string, error: unknown) =>
  new RedisError({
    cause: new RedisSubscribeCause({ message, originalError: originalError(error) }),
  });
