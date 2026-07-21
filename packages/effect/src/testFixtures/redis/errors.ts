import { RedisError, RedisSetCause } from "@/errors/redis";

export const redisFixtureSetError = (message: string, originalError?: unknown) =>
  new RedisError({ cause: new RedisSetCause({ message, originalError }) });
