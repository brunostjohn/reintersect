import { describe, expect, it } from "@effect/vitest";
import { wakeConnectDrain } from "@reintersect/effect/services/connect";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Duration, Effect, Layer, Queue, Ref, Stream, TestClock } from "effect";
import { ConnectWake } from "#connect/types";
import { CONNECT_WAKE_RESUBSCRIBE_CAP, ConnectWakeLive } from "#connect/wake";

const listen = Effect.gen(function* () {
  const { signals } = yield* ConnectWake;
  const heard = yield* Queue.unbounded<void>();

  yield* Stream.runForEach(signals, () => Queue.offer(heard, undefined)).pipe(Effect.forkScoped);

  return heard;
});

const flakySubscription = Effect.gen(function* () {
  const subscriptions = yield* Ref.make(0);

  const layer = Layer.succeed(RedisClientService, {
    subscribe: () =>
      Effect.succeed({
        subscribe: Effect.map(
          Ref.updateAndGet(subscriptions, (count) => count + 1),
          (count) => (count === 1 ? Stream.fail({ _tag: "RedisError" }) : Stream.never),
        ),
      }),
  } as never);

  return { subscriptions, layer };
});

describe("ConnectWakeLive", () => {
  it.effect("signals on subscribing and again for every published wake", () =>
    Effect.gen(function* () {
      const heard = yield* listen;
      const onSubscribing = yield* Effect.as(Queue.take(heard), "signal");

      const afterWakes = yield* Effect.forEach(["first wake", "second wake"], () =>
        wakeConnectDrain.pipe(Effect.zipRight(Queue.take(heard)), Effect.as("signal")),
      );

      expect([onSubscribing, ...afterWakes]).toStrictEqual(["signal", "signal", "signal"]);
    }).pipe(
      Effect.scoped,
      Effect.provide(ConnectWakeLive.pipe(Layer.provideMerge(RedisTestLayer))),
    ),
  );

  it.effect("subscribes again after the subscription fails and signals a catch-up pass", () =>
    Effect.gen(function* () {
      const { subscriptions, layer } = yield* flakySubscription;

      const heard = yield* listen.pipe(Effect.provide(ConnectWakeLive.pipe(Layer.provide(layer))));

      yield* Queue.take(heard);
      yield* TestClock.adjust(Duration.times(CONNECT_WAKE_RESUBSCRIBE_CAP, 2));
      yield* Queue.take(heard);

      expect(yield* Ref.get(subscriptions)).toBe(2);
    }).pipe(Effect.scoped),
  );
});
