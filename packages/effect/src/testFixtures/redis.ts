import type { Scope } from "effect";
import type { RedisError } from "@/errors/redis";
import { Context, Duration, Effect, Layer, Queue } from "effect";
import { RedisClientService } from "@/services/redis";

interface StoredValue {
  value: string;
  expireAt?: number;
}

export interface PublishedMessage {
  channel: string;
  message: string;
}

type SubscriberQueue = Queue.Queue<string>;
type Deliver = (channel: string, message: string) => number;

interface MakeConnectionOptions {
  pipelineStore: Map<string, StoredValue>;
  zsets: Map<string, Map<string, number>>;
  lists: Map<string, string[]>;
  expirations: Map<string, number>;
  deliver: Deliver;
}

export class RedisTest extends Context.Tag("@reintersect/effect/testFixtures/redis")<
  RedisTest,
  {
    /** Key/value store written through the service's `set`/`get`/`delete`. */
    getStore: Effect.Effect<Map<string, StoredValue>>;
    /** Sorted sets written through the raw connection (zadd/zrem/zrange), keyed by redis key. */
    getZsets: Effect.Effect<Map<string, Map<string, number>>>;
    /** Lists written through raw Redis pipelines, keyed by redis key. */
    getLists: Effect.Effect<Map<string, string[]>>;
    /** Messages published via MULTI publish or pub/sub channels, in order. */
    getPublished: Effect.Effect<Array<PublishedMessage>>;
    /** TTL seconds recorded through raw Redis `expire` calls, keyed by redis key. */
    getExpirations: Effect.Effect<Map<string, number>>;
  }
>() {}

const RedisTestLive = Layer.effect(
  RedisTest,
  Effect.sync(() => {
    const store = new Map<string, StoredValue>();
    const zsets = new Map<string, Map<string, number>>();
    const lists = new Map<string, string[]>();
    const published: Array<PublishedMessage> = [];
    const expirations = new Map<string, number>();

    return {
      getStore: Effect.succeed(store),
      getZsets: Effect.succeed(zsets),
      getLists: Effect.succeed(lists),
      getPublished: Effect.succeed(published),
      getExpirations: Effect.succeed(expirations),
    };
  }),
);

/**
 * In-memory ioredis connection covering the sorted-set surface (used by
 * realtime activity). Any other command fails loudly via the proxy.
 */
const makeConnection = ({
  pipelineStore,
  zsets,
  lists,
  expirations,
  deliver,
}: MakeConnectionOptions) => {
  const getZset = (key: string) => {
    let zset = zsets.get(key);
    if (!zset) {
      zset = new Map();
      zsets.set(key, zset);
    }
    return zset;
  };

  const parseScoreBound = (bound: string | number) => {
    if (typeof bound === "number") return { inclusive: true, value: bound };

    const inclusive = !bound.startsWith("(");
    const valueText = inclusive ? bound : bound.slice(1);
    if (valueText === "-inf") return { inclusive, value: -Infinity };
    if (valueText === "+inf" || valueText === "inf") return { inclusive, value: Infinity };
    return { inclusive, value: Number(valueText) };
  };

  const scoreIsInRange = (score: number, min: string | number, max: string | number) => {
    const minBound = parseScoreBound(min);
    const maxBound = parseScoreBound(max);
    const aboveMin = minBound.inclusive ? score >= minBound.value : score > minBound.value;
    const belowMax = maxBound.inclusive ? score <= maxBound.value : score < maxBound.value;
    return aboveMin && belowMax;
  };

  const sliceByRedisRange = (values: string[], start: number, stop: number) => {
    const normalize = (index: number) => (index < 0 ? values.length + index : index);
    const normalizedStart = Math.max(0, normalize(start));
    const normalizedStop = Math.min(values.length - 1, normalize(stop));
    if (normalizedStart > normalizedStop || normalizedStart >= values.length) return [];
    return values.slice(normalizedStart, normalizedStop + 1);
  };

  const createMulti = () => {
    const commands: Array<() => void> = [];
    const multi = {
      zadd: (key: string, score: number, member: string) => {
        commands.push(() => getZset(key).set(member, score));
        return multi;
      },
      expire: (key: string, seconds: number) => {
        commands.push(() => expirations.set(key, seconds));
        return multi;
      },
      zrem: (key: string, member: string) => {
        commands.push(() => zsets.get(key)?.delete(member));
        return multi;
      },
      publish: (channel: string, message: string) => {
        commands.push(() => deliver(channel, message));
        return multi;
      },
      exec: () => {
        for (const command of commands) command();
        return Promise.resolve(commands.map(() => [null, 1] as const));
      },
    };
    return multi;
  };

  const createPipeline = () => {
    const commands: Array<() => readonly [Error | null, unknown]> = [];
    const pipeline = {
      set: (key: string, value: string | number, mode?: string) => {
        commands.push(() => {
          if (mode !== undefined && mode !== "NX") {
            return [new Error(`Unsupported Redis SET mode in test fixture: ${mode}`), null];
          }
          if (mode === "NX" && pipelineStore.has(key)) return [null, null];
          pipelineStore.set(key, { value: String(value) });
          return [null, "OK"];
        });
        return pipeline;
      },
      del: (key: string) => {
        commands.push(() => {
          const deleted = pipelineStore.delete(key) || lists.delete(key);
          return [null, deleted ? 1 : 0];
        });
        return pipeline;
      },
      lpush: (key: string, ...values: string[]) => {
        commands.push(() => {
          const list = lists.get(key) ?? [];
          list.unshift(...[...values].reverse());
          lists.set(key, list);
          return [null, list.length];
        });
        return pipeline;
      },
      lrange: (key: string, start: number, stop: number) => {
        commands.push(() => [null, sliceByRedisRange(lists.get(key) ?? [], start, stop)]);
        return pipeline;
      },
      publish: (channel: string, message: string) => {
        commands.push(() => [null, deliver(channel, message)]);
        return pipeline;
      },
      exec: () => Promise.resolve(commands.map((command) => command())),
    };
    return pipeline;
  };

  const implemented = {
    multi: createMulti,
    pipeline: createPipeline,
    zadd: (key: string, score: number, member: string) => {
      getZset(key).set(member, score);
      return Promise.resolve(1);
    },
    zrem: (key: string, member: string) => {
      zsets.get(key)?.delete(member);
      return Promise.resolve(1);
    },
    zremrangebyscore: (key: string, min: string | number, max: string | number) => {
      const zset = zsets.get(key);
      if (!zset) return Promise.resolve(0);
      let removed = 0;
      for (const [member, score] of zset) {
        if (scoreIsInRange(score, min, max)) {
          zset.delete(member);
          removed += 1;
        }
      }
      return Promise.resolve(removed);
    },
    zrange: (key: string, start: number, stop: number) => {
      const zset = zsets.get(key);
      if (!zset) return Promise.resolve([]);
      const sortedMembers = [...zset.entries()]
        .sort((a, b) => a[1] - b[1])
        .map(([member]) => member);
      return Promise.resolve(sliceByRedisRange(sortedMembers, start, stop));
    },
    publish: (channel: string, message: string) => Promise.resolve(deliver(channel, message)),
    expire: (key: string, seconds: number) => {
      expirations.set(key, seconds);
      return Promise.resolve(1);
    },
  };

  return new Proxy(implemented, {
    get: (target, prop) => {
      if (prop in target) return target[prop as keyof typeof target];
      if (typeof prop === "symbol") return undefined;
      return () => Promise.reject(new Error(`Unsupported Redis command in test fixture: ${prop}`));
    },
  });
};

const RedisTestService = Layer.effect(
  RedisClientService,
  Effect.gen(function* () {
    const redis = yield* RedisTest;
    const pipelineStore = yield* redis.getStore;
    const zsets = yield* redis.getZsets;
    const lists = yield* redis.getLists;
    const published = yield* redis.getPublished;
    const expirations = yield* redis.getExpirations;
    const subscribers = new Map<string, Set<SubscriberQueue>>();
    const deliver = (channel: string, message: string) => {
      published.push({ channel, message });
      const channelSubscribers = subscribers.get(channel);
      if (!channelSubscribers) return 0;
      for (const queue of channelSubscribers) {
        Queue.unsafeOffer(queue, message);
      }
      return channelSubscribers.size;
    };
    const connection = makeConnection({ pipelineStore, zsets, lists, expirations, deliver });

    const has = (key: string) =>
      Effect.gen(function* () {
        const store = yield* redis.getStore;
        const entry = store.get(key);
        if (!entry) return false;
        if (entry.expireAt && Date.now() > entry.expireAt) {
          store.delete(key);
          return false;
        }
        return true;
      }) as Effect.Effect<boolean, RedisError>;

    const get = (key: string) =>
      Effect.gen(function* () {
        const store = yield* redis.getStore;
        const entry = store.get(key);
        if (!entry) return null;
        if (entry.expireAt && Date.now() > entry.expireAt) {
          store.delete(key);
          return null;
        }
        return entry.value;
      }) as Effect.Effect<string | null, RedisError>;

    const set = (
      key: string,
      value: string | object,
      options?: { expire?: Duration.Duration; get?: boolean },
    ) =>
      Effect.gen(function* () {
        const store = yield* redis.getStore;
        const serialized = typeof value === "object" ? JSON.stringify(value) : value;
        const expireAt = options?.expire
          ? Date.now() + Duration.toMillis(options.expire)
          : undefined;
        store.set(key, { value: serialized, expireAt });
        if (options?.get) return serialized;
        return true as const;
      }) as Effect.Effect<string | true | null, RedisError>;

    const del = (key: string) =>
      Effect.gen(function* () {
        const store = yield* redis.getStore;
        return store.delete(key) ? 1 : 0;
      }) as Effect.Effect<number, RedisError>;

    const subscribe = <A extends string | Buffer<ArrayBufferLike>>(channel: string) =>
      Effect.succeed({
        publish: (message: A) =>
          Effect.sync(() => deliver(channel, message.toString())) as Effect.Effect<
            number,
            RedisError
          >,
        publishAll: (messages: Iterable<A>) =>
          Effect.sync(() => {
            for (const message of messages) {
              deliver(channel, message.toString());
            }
            return true;
          }) as Effect.Effect<boolean, RedisError>,
        subscribe: Effect.gen(function* () {
          const queue = yield* Queue.unbounded<string>();
          let channelSubscribers = subscribers.get(channel);
          if (!channelSubscribers) {
            channelSubscribers = new Set();
            subscribers.set(channel, channelSubscribers);
          }
          channelSubscribers.add(queue);
          yield* Effect.addFinalizer(() =>
            Effect.sync(() => {
              channelSubscribers.delete(queue);
              if (channelSubscribers.size === 0) subscribers.delete(channel);
            }),
          );
          return queue as unknown as Queue.Queue<A>;
        }) as unknown as Effect.Effect<Queue.Queue<A>, RedisError, Scope.Scope>,
      });

    return {
      _tag: "@reintersect/backend/redis/RedisClientService" as const,
      getBunConnection: connection as any,
      getConnection: connection as any,
      has,
      get,
      set,
      delete: del,
      subscribe,
      ping: Effect.succeed(["PONG", "PONG"] as const) as Effect.Effect<
        ["PONG", "PONG"],
        RedisError
      >,
    };
  }),
);

export const RedisTestLayer = Layer.mergeAll(
  RedisTestLive,
  RedisTestService.pipe(Layer.provide(RedisTestLive)),
);
