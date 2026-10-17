import type { ListenerExitReason } from "./types";
import { callListenerLeaseName } from "@reintersect/effect/calls";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Deferred, Effect, Fiber } from "effect";

export const callListenerLease = (callId: string) =>
  Effect.map(RedisClientService, (redis) => redis.synchronizedMutex(callListenerLeaseName(callId)));

export const holdLease = Effect.fn("calls.listener.holdLease")(function* (callId: string) {
  const lease = yield* callListenerLease(callId);

  const acquired = yield* Deferred.make<void, Effect.Effect.Error<typeof lease.lock>>();
  const holder = yield* lease.lock.pipe(
    Effect.zipRight(Deferred.succeed(acquired, undefined)),
    Effect.zipRight(Effect.never),
    Effect.scoped,
    Effect.catchAll((error) => Deferred.fail(acquired, error)),
    Effect.forkScoped,
  );

  yield* Deferred.await(acquired);

  return { lost: Fiber.await(holder).pipe(Effect.as<ListenerExitReason>("lease_lost")) };
});
