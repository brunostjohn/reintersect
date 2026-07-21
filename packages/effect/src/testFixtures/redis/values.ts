import type {
  ReadStoredRedisValueOptions,
  RedisFixtureState,
  StoredRedisValue,
  WriteStoredRedisValueOptions,
} from "./types";
import { Duration } from "effect";

export const storedRedisValueToString = (value: string | Uint8Array) =>
  typeof value === "string" ? value : Buffer.from(value).toString();

export const storedRedisValueToBuffer = (
  value: string | Uint8Array | undefined,
): Buffer<ArrayBufferLike> | null => {
  if (value === undefined) return null;
  if (typeof value === "string") return Buffer.from(value);
  return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
};

export const readStoredRedisValue = ({
  key,
  now,
  state,
}: ReadStoredRedisValueOptions): StoredRedisValue | undefined => {
  const stored = state.store.get(key);
  if (stored === undefined) return undefined;
  if (stored.expireAt === undefined || now <= stored.expireAt) return stored;

  state.store.delete(key);
  state.expirations.delete(key);
  return undefined;
};

export const writeStoredRedisValue = ({
  key,
  now,
  state,
  ttlSeconds,
  value,
}: WriteStoredRedisValueOptions): void => {
  const expireAt =
    ttlSeconds === undefined ? undefined : now + Duration.toMillis(Duration.seconds(ttlSeconds));
  state.store.set(key, {
    expireAt,
    value: typeof value === "string" ? value : Uint8Array.from(value),
  });
  if (ttlSeconds !== undefined) state.expirations.set(key, ttlSeconds);
};

export const makeRedisValueStore = (state: RedisFixtureState) => ({
  read: (options: Omit<ReadStoredRedisValueOptions, "state">) =>
    readStoredRedisValue({ ...options, state }),
  write: (options: Omit<WriteStoredRedisValueOptions, "state">) =>
    writeStoredRedisValue({ ...options, state }),
});
