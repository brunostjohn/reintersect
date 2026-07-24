import type { Effect, MutableList } from "effect";

export interface StoredRedisValue {
  readonly expireAt?: number;
  readonly value: string | Uint8Array;
}

export interface PublishedRedisMessage {
  readonly channel: string;
  readonly message: string;
}

export type RedisSubscriber = (message: string) => boolean;
export type DeliverRedisMessage = (channel: string, message: string) => number;

export interface RedisFixtureState {
  readonly expirations: Map<string, number>;
  readonly lists: Map<string, string[]>;
  readonly published: MutableList.MutableList<PublishedRedisMessage>;
  readonly sets: Map<string, Set<string>>;
  readonly store: Map<string, StoredRedisValue>;
  readonly subscribers: Map<string, Set<RedisSubscriber>>;
  readonly zsets: Map<string, Map<string, number>>;
}

export interface RedisTestService {
  readonly getExpirations: Effect.Effect<Map<string, number>>;
  readonly getLists: Effect.Effect<Map<string, string[]>>;
  readonly getPublished: Effect.Effect<Array<PublishedRedisMessage>>;
  readonly getSets: Effect.Effect<Map<string, Set<string>>>;
  readonly getStore: Effect.Effect<Map<string, StoredRedisValue>>;
  readonly getZsets: Effect.Effect<Map<string, Map<string, number>>>;
}

export interface ReadStoredRedisValueOptions {
  readonly key: string;
  readonly now: number;
  readonly state: RedisFixtureState;
}

export interface WriteStoredRedisValueOptions {
  readonly key: string;
  readonly now: number;
  readonly state: RedisFixtureState;
  readonly ttlSeconds?: number;
  readonly value: string | Uint8Array;
}

export interface RedisValueStore {
  readonly read: (
    options: Omit<ReadStoredRedisValueOptions, "state">,
  ) => StoredRedisValue | undefined;
  readonly write: (options: Omit<WriteStoredRedisValueOptions, "state">) => void;
}

export type RedisSetArguments = readonly [
  key: string,
  value: string | number | Uint8Array,
  expireMode?: string,
  ttlSeconds?: number,
  setMode?: string,
];

export type RedisScanArguments = readonly [
  cursor: string,
  matchToken: string,
  pattern: string,
  countToken: string,
  count: number,
];

export type RedisPipelineResult = readonly [Error | null, unknown];
export type RedisPipelineCommand = () => RedisPipelineResult;
export type RedisMultiCommand = () => void;

export interface FakeRedisPipeline {
  readonly del: (key: string) => FakeRedisPipeline;
  readonly exec: () => Promise<ReadonlyArray<RedisPipelineResult>>;
  readonly lpush: (key: string, ...values: string[]) => FakeRedisPipeline;
  readonly lrange: (key: string, start: number, stop: number) => FakeRedisPipeline;
  readonly publish: (channel: string, message: string) => FakeRedisPipeline;
  readonly set: (key: string, value: string | number, mode?: string) => FakeRedisPipeline;
}

export interface FakeRedisMulti {
  readonly exec: () => Promise<ReadonlyArray<readonly [null, number]>>;
  readonly expire: (key: string, seconds: number) => FakeRedisMulti;
  readonly publish: (channel: string, message: string) => FakeRedisMulti;
  readonly sadd: (key: string, ...members: string[]) => FakeRedisMulti;
  readonly zadd: (key: string, score: number, member: string) => FakeRedisMulti;
  readonly zrem: (key: string, member: string) => FakeRedisMulti;
}

export interface MakeRedisTransactionOptions {
  readonly deliver: DeliverRedisMessage;
  readonly state: RedisFixtureState;
  readonly values: RedisValueStore;
}

export interface MakeRedisConnectionOptions extends MakeRedisTransactionOptions {
  readonly values: RedisValueStore;
}

export interface RedisSubscriptionStreamOptions<A> {
  readonly channel: string;
  readonly decode: (message: string) => A;
  readonly state: RedisFixtureState;
}

export interface RedisScoreBound {
  readonly inclusive: boolean;
  readonly value: number;
}
