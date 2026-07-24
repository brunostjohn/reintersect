import type { MakeRedisConnectionOptions, RedisScanArguments, RedisSetArguments } from "./types";
import { Array, MutableList, pipe } from "effect";
import Redis from "ioredis";
import { runRedisAdapterCommand } from "./adapter";
import {
  getRedisSortedSet,
  redisScoreIsInRange,
  sliceByRedisRange,
  sortedRedisMembers,
} from "./ranges";
import { makeRedisMulti, makeRedisPipeline } from "./transactions";
import { storedRedisValueToBuffer, storedRedisValueToString } from "./values";

export const makeRedisConnection = ({
  deliver,
  state,
  values,
}: MakeRedisConnectionOptions): Redis => {
  const command = <A>(name: string, evaluate: () => A) => runRedisAdapterCommand(name, evaluate);
  const transactions = { deliver, state, values };
  const implemented = {
    dbsize: () => command("dbsize", () => state.store.size),
    expire: (key: string, seconds: number) =>
      command("expire", () => {
        state.expirations.set(key, seconds);
        return 1;
      }),
    flushdb: () =>
      command("flushdb", () => {
        state.store.clear();
        state.zsets.clear();
        state.lists.clear();
        state.sets.clear();
        state.expirations.clear();
        MutableList.reset(state.published);
        return "OK" as const;
      }),
    get: (key: string) =>
      command("get", () => {
        const stored = values.read({ key, now: Date.now() });
        return stored === undefined ? null : storedRedisValueToString(stored.value);
      }),
    getBuffer: (key: string) =>
      command("getBuffer", () => {
        const stored = values.read({ key, now: Date.now() });
        return storedRedisValueToBuffer(stored?.value);
      }),
    multi: () => makeRedisMulti(transactions),
    pipeline: () => makeRedisPipeline(transactions),
    publish: (channel: string, message: string) =>
      command("publish", () => deliver(channel, message)),
    scan: (...[_cursor, matchToken, pattern, countToken]: RedisScanArguments) =>
      command("scan", () => {
        if (matchToken !== "MATCH" || countToken !== "COUNT" || !pattern.endsWith("*")) {
          throw new Error("Unsupported Redis SCAN arguments in test fixture.");
        }
        const prefix = pattern.substring(0, pattern.length - 1);
        const keys = pipe(
          state.store.keys(),
          Array.fromIterable,
          Array.filter((key) => key.startsWith(prefix)),
        );
        return ["0", keys] satisfies [string, string[]];
      }),
    set: (...[key, incoming, expireMode, ttlSeconds, setMode]: RedisSetArguments) =>
      command("set", () => {
        if (expireMode !== undefined && expireMode !== "EX") {
          throw new Error(`Unsupported Redis SET expiry mode: ${expireMode}`);
        }
        if (setMode !== undefined && setMode !== "NX") {
          throw new Error(`Unsupported Redis SET mode: ${setMode}`);
        }
        if (setMode === "NX" && values.read({ key, now: Date.now() }) !== undefined) return null;
        const value = typeof incoming === "number" ? String(incoming) : incoming;
        values.write({ key, now: Date.now(), ttlSeconds, value });
        return "OK" as const;
      }),
    sadd: (key: string, ...members: string[]) =>
      command("sadd", () => {
        const set = state.sets.get(key) ?? new Set<string>();
        const initialSize = set.size;
        members.forEach((member) => {
          set.add(member);
        });
        state.sets.set(key, set);
        return set.size - initialSize;
      }),
    smembers: (key: string) =>
      command("smembers", () => Array.fromIterable(state.sets.get(key) ?? [])),
    spop: (key: string, count: number) =>
      command("spop", () => {
        const set = state.sets.get(key);
        if (set === undefined) return Array.empty<string>();

        const selected = pipe(set, Array.fromIterable, Array.take(count));
        selected.forEach((member) => {
          set.delete(member);
        });
        if (set.size === 0) {
          state.sets.delete(key);
          state.expirations.delete(key);
        }

        return selected;
      }),
    unlink: (...keys: ReadonlyArray<string>) =>
      command("unlink", () =>
        Array.reduce(keys, 0, (removed, key) => {
          const deleted =
            state.store.delete(key) ||
            state.lists.delete(key) ||
            state.sets.delete(key) ||
            state.zsets.delete(key);
          state.expirations.delete(key);
          return deleted ? removed + 1 : removed;
        }),
      ),
    zadd: (key: string, score: number, member: string) =>
      command("zadd", () => {
        getRedisSortedSet(state.zsets, key).set(member, score);
        return 1;
      }),
    zrange: (key: string, start: number, stop: number) =>
      command("zrange", () => {
        const sortedSet = state.zsets.get(key);
        return sortedSet === undefined
          ? Array.empty<string>()
          : sliceByRedisRange(sortedRedisMembers(sortedSet), start, stop);
      }),
    zrem: (key: string, member: string) =>
      command("zrem", () => (state.zsets.get(key)?.delete(member) ? 1 : 0)),
    zremrangebyscore: (key: string, min: string | number, max: string | number) =>
      command("zremrangebyscore", () => {
        const sortedSet = state.zsets.get(key);
        if (sortedSet === undefined) return 0;
        return pipe(
          sortedSet,
          Array.fromIterable,
          Array.reduce(0, (removed, [member, score]) =>
            redisScoreIsInRange(score, min, max) && sortedSet.delete(member)
              ? removed + 1
              : removed,
          ),
        );
      }),
  };
  const target = new Redis({ lazyConnect: true });
  return new Proxy(target, {
    get: (redis, property, receiver) => {
      if (typeof property === "symbol") return Reflect.get(redis, property, receiver);
      if (Object.hasOwn(implemented, property)) return Reflect.get(implemented, property);
      return () =>
        command(property, () => {
          throw new Error(`Unsupported Redis command in test fixture: ${property}`);
        });
    },
  });
};
