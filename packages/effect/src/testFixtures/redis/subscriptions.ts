import type { RedisFixtureState, RedisSubscriber } from "./types";
import { Array, Effect, Mailbox, MutableList, Option, pipe } from "effect";
import { makeRedisStringPubSub } from "@/services/redis/schemaPubSub";

export const deliverRedisMessage = (state: RedisFixtureState, channel: string, message: string) => {
  MutableList.append(state.published, { channel, message });
  const subscribers = state.subscribers.get(channel);
  if (subscribers === undefined) return 0;
  pipe(
    subscribers,
    Array.fromIterable,
    Array.forEach((subscriber) => {
      subscriber(message);
    }),
  );
  return subscribers.size;
};

const makeRedisSubscriptionStream = Effect.fn("redis.fixture.makeSubscriptionStream")(function* <A>(
  state: RedisFixtureState,
  channel: string,
  decode: (message: string) => A,
) {
  const mailbox = yield* Mailbox.make<A>();
  const subscribers = Option.fromNullable(state.subscribers.get(channel)).pipe(
    Option.getOrElse(() => {
      const created = new Set<RedisSubscriber>();
      state.subscribers.set(channel, created);
      return created;
    }),
  );
  const subscriber = (message: string) => mailbox.unsafeOffer(decode(message));
  subscribers.add(subscriber);
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      subscribers.delete(subscriber);
      if (subscribers.size === 0) state.subscribers.delete(channel);
    }).pipe(Effect.zipRight(mailbox.shutdown), Effect.asVoid),
  );
  return Mailbox.toStream(mailbox);
});

const publishAllStrings = Effect.fn("redis.fixture.publishAllStrings")(function* (
  state: RedisFixtureState,
  channel: string,
  messages: Iterable<string>,
) {
  yield* Effect.forEach(
    messages,
    (message) => Effect.sync(() => deliverRedisMessage(state, channel, message)),
    { discard: true },
  );
  return true;
});

const publishAllBuffers = Effect.fn("redis.fixture.publishAllBuffers")(function* (
  state: RedisFixtureState,
  channel: string,
  messages: Iterable<Buffer<ArrayBufferLike>>,
) {
  yield* Effect.forEach(
    messages,
    (message) => Effect.sync(() => deliverRedisMessage(state, channel, message.toString())),
    { discard: true },
  );
  return true;
});

export const makeRedisStringSubscription = Effect.fn("redis.fixture.stringSubscription")(
  (state: RedisFixtureState, channel: string) =>
    Effect.succeed(
      makeRedisStringPubSub({
        publish: Effect.fn("redis.fixture.publishString")((message: string) =>
          Effect.sync(() => deliverRedisMessage(state, channel, message)),
        ),
        publishAll: Effect.fn("redis.fixture.publishAllString")((messages: Iterable<string>) =>
          publishAllStrings(state, channel, messages),
        ),
        subscribe: makeRedisSubscriptionStream(state, channel, (message) => message),
      }),
    ),
);

export const makeRedisBufferSubscription = Effect.fn("redis.fixture.bufferSubscription")(
  (state: RedisFixtureState, channel: string) =>
    Effect.succeed({
      publish: Effect.fn("redis.fixture.publishBuffer")((message: Buffer<ArrayBufferLike>) =>
        Effect.sync(() => deliverRedisMessage(state, channel, message.toString())),
      ),
      publishAll: Effect.fn("redis.fixture.publishAllBuffer")(
        (messages: Iterable<Buffer<ArrayBufferLike>>) =>
          publishAllBuffers(state, channel, messages),
      ),
      subscribe: makeRedisSubscriptionStream(state, channel, Buffer.from),
    }),
);
