export const REDIS_KEY_VALUE_STORE_KEY_PREFIX = "reintersect::{key-value-store}::";

export const makeRedisKeyValueStoreKey = (key: string) =>
  `${REDIS_KEY_VALUE_STORE_KEY_PREFIX}${key}`;

export const REDIS_KEY_VALUE_STORE_KEY_PATTERN = `${REDIS_KEY_VALUE_STORE_KEY_PREFIX}*`;
