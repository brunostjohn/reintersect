import { Deferred, Effect, Exit } from "effect";

const drain = Effect.runSync(Deferred.make<void>());

export const signalDrain = () => Deferred.unsafeDone(drain, Exit.void);

export const drainRequested = Deferred.await(drain);

export const drainSignaled = Deferred.isDone(drain);
