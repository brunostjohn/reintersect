import type { Effect, Fiber, Mailbox, Option, ParseResult, Schema, Scope } from "effect";
import type { RedisError } from "#errors/redis";
import type {
  MutexLockAlreadyHeldError,
  MutexLockNotOwnedError,
} from "#errors/redisSynchronization";
import type { RedisStreamAtomicTransition } from "#services/redis/streamTypes";
import type { MutexBreakOutcome, MutexLease } from "#services/redis/synchronization/mutex/protocol";

export type RedisSynchronizationFailure = RedisError | ParseResult.ParseError;

export interface RedisSynchronizationMailbox<A> {
  readonly attach: Effect.Effect<
    Mailbox.ReadonlyMailbox<A, RedisSynchronizationFailure>,
    RedisSynchronizationFailure,
    Scope.Scope
  >;
}

export interface RedisSynchronizationAdapter {
  readonly atomicTransition: RedisStreamAtomicTransition;
  readonly mailbox: <A, I>(options: {
    readonly id: string;
    readonly message: Schema.Schema<A, I>;
  }) => RedisSynchronizationMailbox<A>;
}

export interface RedisMutex {
  readonly id: string;
  readonly unlockId: string;
  readonly lock: Effect.Effect<
    void,
    RedisSynchronizationFailure | MutexLockAlreadyHeldError,
    Scope.Scope
  >;
  readonly awaitLock: Effect.Effect<void, RedisSynchronizationFailure, Scope.Scope>;
  readonly adopt: Effect.Effect<
    void,
    RedisSynchronizationFailure | MutexLockNotOwnedError,
    Scope.Scope
  >;
  readonly unsafeLock: Effect.Effect<void, RedisSynchronizationFailure | MutexLockAlreadyHeldError>;
  readonly unsafeAwaitLock: Effect.Effect<void, RedisSynchronizationFailure>;
  readonly isLocked: Effect.Effect<boolean, RedisSynchronizationFailure>;
  readonly lease: Effect.Effect<Option.Option<MutexLease>, RedisSynchronizationFailure>;
  readonly renew: Effect.Effect<void, RedisSynchronizationFailure | MutexLockNotOwnedError>;
  readonly unlock: Effect.Effect<void, RedisSynchronizationFailure | MutexLockNotOwnedError>;
  readonly forceRelease: Effect.Effect<void, RedisSynchronizationFailure>;
  readonly breakIfHeldBy: (
    lease: MutexLease,
  ) => Effect.Effect<MutexBreakOutcome, RedisSynchronizationFailure>;
  readonly passLock: (
    unlockId: string,
  ) => Effect.Effect<void, RedisSynchronizationFailure | MutexLockNotOwnedError>;
}

export interface RedisFiberInterrupt {
  readonly id: string;
  readonly attachFiber: <A, E>(
    fiber: Fiber.RuntimeFiber<A, E>,
  ) => Effect.Effect<void, RedisSynchronizationFailure, Scope.Scope>;
  readonly interrupt: Effect.Effect<void, RedisSynchronizationFailure>;
}

export interface RedisOneShot {
  readonly id: string;
  readonly await: Effect.Effect<void, RedisSynchronizationFailure>;
  readonly send: Effect.Effect<void, RedisSynchronizationFailure>;
}

export interface RedisMutexOptions {
  readonly unlockId?: string;
}

export interface RedisSynchronization {
  readonly synchronizedMutex: (id?: string, options?: RedisMutexOptions) => RedisMutex;
  readonly synchronizedFiberInterrupt: (id?: string) => RedisFiberInterrupt;
  readonly oneShot: (id?: string) => RedisOneShot;
}
