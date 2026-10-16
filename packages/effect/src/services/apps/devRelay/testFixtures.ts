import type { AppDevRelayDeliveryFrame } from "@reintersect/api/apps";
import type { AppDevRelayBusMessage, AppDevRelayRegistryEntry } from "./schemas";
import type { AppDevRelayClaim } from "./types";
import { Context, Deferred, Effect, HashMap, Layer, Option, Queue, Ref, Stream } from "effect";
import { RedisError, RedisSubscribeCause } from "#errors/index";
import { AppDevRelayBus } from "./bus";
import { AppDevRelayHub } from "./hub";
import { AppDevRelayRegistry } from "./registry";

type Entries = HashMap.HashMap<string, AppDevRelayRegistryEntry>;

const entryOf = ({ replicaId, connectionId }: AppDevRelayClaim) => ({ replicaId, connectionId });

const owns = (claim: AppDevRelayClaim) => (entry: AppDevRelayRegistryEntry) =>
  entry.replicaId === claim.replicaId && entry.connectionId === claim.connectionId;

export const memoryDevRelayInfrastructure = Effect.gen(function* () {
  const entries = yield* Ref.make<Entries>(HashMap.empty());
  const channels = yield* Ref.make(HashMap.empty<string, Queue.Queue<AppDevRelayBusMessage>>());
  const drops = yield* Ref.make(HashMap.empty<string, Deferred.Deferred<never, RedisError>>());

  const registry = AppDevRelayRegistry.make({
    claim: (claim) =>
      Ref.modify(
        entries,
        (current) =>
          [
            HashMap.get(current, claim.installId),
            HashMap.set(current, claim.installId, entryOf(claim)),
          ] as const,
      ),
    refresh: (claim) =>
      Ref.modify(entries, (current): readonly [boolean, Entries] =>
        Option.match(HashMap.get(current, claim.installId), {
          onNone: () => [true, HashMap.set(current, claim.installId, entryOf(claim))],
          onSome: (entry) => [owns(claim)(entry), current],
        }),
      ),
    release: (claim) =>
      Ref.modify(entries, (current): readonly [boolean, Entries] =>
        Option.match(Option.filter(HashMap.get(current, claim.installId), owns(claim)), {
          onNone: () => [false, current],
          onSome: () => [true, HashMap.remove(current, claim.installId)],
        }),
      ),
    lookup: (installId) => Effect.map(Ref.get(entries), HashMap.get(installId)),
  });
  const bus = AppDevRelayBus.make({
    publish: ({ replicaId, message }) =>
      Effect.map(Ref.get(channels), HashMap.get(replicaId)).pipe(
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.succeed(0),
            onSome: (queue) => Queue.offer(queue, message).pipe(Effect.as(1)),
          }),
        ),
      ),
    subscribe: (replicaId) =>
      Effect.acquireRelease(
        Queue.unbounded<AppDevRelayBusMessage>().pipe(
          Effect.tap((queue) => Ref.update(channels, HashMap.set(replicaId, queue))),
        ),
        () => Ref.update(channels, HashMap.remove(replicaId)),
      ).pipe(
        Effect.zip(
          Deferred.make<never, RedisError>().pipe(
            Effect.tap((drop) => Ref.update(drops, HashMap.set(replicaId, drop))),
          ),
        ),
        Effect.map(([queue, drop]) =>
          Stream.fromQueue(queue).pipe(Stream.interruptWhen(Deferred.await(drop))),
        ),
      ),
  });
  const dropSubscription = (replicaId: string) =>
    Effect.flatMap(Ref.get(drops), (current) =>
      Option.match(HashMap.get(current, replicaId), {
        onNone: () => Effect.void,
        onSome: (drop) =>
          Deferred.fail(
            drop,
            new RedisError({ cause: new RedisSubscribeCause({ message: "Connection reset" }) }),
          ).pipe(Effect.asVoid),
      }),
    );
  const layer = Layer.merge(
    Layer.succeed(AppDevRelayRegistry, registry),
    Layer.succeed(AppDevRelayBus, bus),
  );

  return { entries, layer, dropSubscription };
});

export const buildDevRelayHub = <E>(
  infrastructure: Layer.Layer<AppDevRelayRegistry | AppDevRelayBus, E>,
) =>
  Layer.build(
    AppDevRelayHub.DefaultWithoutDependencies.pipe(Layer.provide(infrastructure), Layer.fresh),
  ).pipe(Effect.map(Context.get(AppDevRelayHub)));

export const fakeDevServerSocket = Effect.gen(function* () {
  const frames = yield* Queue.unbounded<AppDevRelayDeliveryFrame>();

  return {
    frames,
    send: (frame: AppDevRelayDeliveryFrame) => Queue.offer(frames, frame).pipe(Effect.asVoid),
  };
});
