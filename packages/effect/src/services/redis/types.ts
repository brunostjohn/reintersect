import type { RedisClient as BunRedisClient } from "bun";
import type { Duration, Effect, Option, ParseResult, Schema, Scope, Stream } from "effect";
import type Redis from "ioredis";
import type { RedisError } from "#errors/index";

export interface RedisPubSub<A> {
  readonly publish: (message: A) => Effect.Effect<number, RedisError>;
  readonly publishAll: (messages: Iterable<A>) => Effect.Effect<boolean, RedisError>;
  readonly subscribe: Effect.Effect<Stream.Stream<A, RedisError>, RedisError, Scope.Scope>;
}

export interface RedisSchemaPubSub<A, R> {
  readonly publish: (message: A) => Effect.Effect<number, RedisError | ParseResult.ParseError, R>;
  readonly publishAll: (
    messages: Iterable<A>,
  ) => Effect.Effect<boolean, RedisError | ParseResult.ParseError, R>;
  readonly subscribe: Effect.Effect<
    Stream.Stream<A, RedisError | ParseResult.ParseError, R>,
    RedisError,
    Scope.Scope
  >;
}

export interface RedisStringPubSub extends RedisPubSub<string> {
  readonly forSchema: <A, I, R>(schema: Schema.Schema<A, I, R>) => RedisSchemaPubSub<A, R>;
}

export interface RedisSetOptions {
  readonly expire?: Duration.Duration;
  readonly get?: boolean;
}

export type RedisSetBytesOptions = Pick<RedisSetOptions, "expire">;

export interface RedisScanOptions {
  readonly count: number;
  readonly cursor: string;
  readonly match: string;
}

export interface RedisConnections {
  readonly bun: Option.Option<BunRedisClient>;
  readonly io: Redis;
}

export interface RedisSubscriptionOptions {
  readonly channel: string;
  readonly redis: Redis;
}

export interface RedisSubscriptionReleaseOptions {
  readonly channel: string;
  readonly subscription: Redis;
}
