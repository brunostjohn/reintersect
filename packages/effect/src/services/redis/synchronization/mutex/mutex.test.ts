import type {
  RedisSynchronizationAdapter,
  RedisSynchronizationMailbox,
} from "#services/redis/synchronization/types";
import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Exit, Fiber, Mailbox, Option, Ref, TestClock } from "effect";
import { redisConnectionError } from "#services/redis/errors";
import { makeRedisMutex } from "#services/redis/synchronization/mutex/index";
import { MUTEX_LEASE_EXPIRY_JITTER } from "./acquisition";

const lockedResult = JSON.stringify({
  accepted: true,
  reason: "acquired",
  operationId: "operation",
  now: 1000,
  state: {
    status: "locked",
    acquisitionId: "acquisition",
    unlockId: "owner",
    leaseUntil: 61_000,
  },
});

const unlockedResult = JSON.stringify({
  accepted: true,
  reason: "released",
  operationId: "operation",
  now: 1001,
  state: {
    status: "unlocked",
    acquisitionId: null,
    unlockId: null,
    leaseUntil: null,
  },
});

const makeMailbox = <A>(): RedisSynchronizationMailbox<A> => ({
  attach: Effect.gen(function* () {
    const mailbox = yield* Mailbox.make<A>();

    yield* Effect.addFinalizer(() => mailbox.shutdown.pipe(Effect.asVoid));
    return mailbox;
  }),
});

const makeBoundaryAdapter = Effect.gen(function* () {
  const acquired = yield* Deferred.make<void>();
  const releaseAcquire = yield* Deferred.make<void>();
  const releases = yield* Ref.make(0);

  const adapter: RedisSynchronizationAdapter = {
    atomicTransition: ({ arguments: args }) => {
      if (args[0] === "acquire") {
        return Deferred.succeed(acquired, undefined).pipe(
          Effect.andThen(Deferred.await(releaseAcquire)),
          Effect.as(lockedResult),
        );
      }

      if (args[0] === "release") {
        return Ref.update(releases, (count) => count + 1).pipe(Effect.as(unlockedResult));
      }

      return Effect.succeed(lockedResult);
    },
    mailbox: () => makeMailbox(),
  };

  return { acquired, adapter, releaseAcquire, releases };
});

const makeSerializedLeaseAdapter = Effect.gen(function* () {
  const acquisitionId = yield* Ref.make("");
  const allowRenew = yield* Deferred.make<void>();
  const intentionalStarted = yield* Deferred.make<void>();
  const renewStarted = yield* Deferred.make<void>();
  const state = yield* Ref.make<"locked" | "passed" | "released">("locked");

  const adapter: RedisSynchronizationAdapter = {
    atomicTransition: ({ arguments: args }) => {
      if (args[0] === "acquire") {
        return Ref.set(acquisitionId, args[3]).pipe(
          Effect.andThen(Ref.set(state, "locked")),
          Effect.as(
            JSON.stringify({
              accepted: true,
              reason: "acquired",
              operationId: args[1],
              now: 1000,
              state: {
                status: "locked",
                acquisitionId: args[3],
                unlockId: args[2],
                leaseUntil: 61_000,
              },
            }),
          ),
        );
      }

      if (args[0] === "renew") {
        return Deferred.succeed(renewStarted, undefined).pipe(
          Effect.andThen(Deferred.await(allowRenew)),
          Effect.andThen(Ref.get(state)),
          Effect.flatMap((current) =>
            Effect.gen(function* () {
              const currentAcquisitionId = yield* Ref.get(acquisitionId);

              if (current === "locked") {
                return JSON.stringify({
                  accepted: true,
                  reason: "renewed",
                  operationId: args[1],
                  now: 21_000,
                  state: {
                    status: "locked",
                    acquisitionId: currentAcquisitionId,
                    unlockId: "owner",
                    leaseUntil: 81_000,
                  },
                });
              }

              return JSON.stringify({
                accepted: false,
                reason: "not-owned",
                operationId: args[1],
                now: 21_000,
                state:
                  current === "released"
                    ? {
                        status: "unlocked",
                        acquisitionId: null,
                        unlockId: null,
                        leaseUntil: null,
                      }
                    : {
                        status: "locked",
                        acquisitionId: currentAcquisitionId,
                        unlockId: "next-owner",
                        leaseUntil: 81_000,
                      },
              });
            }),
          ),
          Effect.uninterruptible,
        );
      }

      if (args[0] === "pass") {
        return Effect.gen(function* () {
          const currentAcquisitionId = yield* Ref.get(acquisitionId);

          yield* Deferred.succeed(intentionalStarted, undefined);
          yield* Ref.set(state, "passed");

          return JSON.stringify({
            accepted: true,
            reason: "passed",
            operationId: args[1],
            now: 21_001,
            state: {
              status: "locked",
              acquisitionId: currentAcquisitionId,
              unlockId: args[4],
              leaseUntil: 81_001,
            },
          });
        });
      }

      if (args[0] === "release") {
        return Effect.gen(function* () {
          const current = yield* Ref.get(state);

          yield* Deferred.succeed(intentionalStarted, undefined);

          if (current === "passed") {
            return JSON.stringify({
              accepted: false,
              reason: "not-owned",
              operationId: args[1],
              now: 21_001,
              state: {
                status: "locked",
                acquisitionId: yield* Ref.get(acquisitionId),
                unlockId: "next-owner",
                leaseUntil: 81_001,
              },
            });
          }

          yield* Ref.set(state, "released");
          return unlockedResult;
        });
      }

      return Effect.succeed(lockedResult);
    },
    mailbox: () => makeMailbox(),
  };

  return { adapter, allowRenew, intentionalStarted, renewStarted };
});

const assertIntentionalTransitionIsSerialized = (action: "pass" | "release") =>
  Effect.gen(function* () {
    const test = yield* makeSerializedLeaseAdapter;
    const beginIntentional = yield* Deferred.make<void>();
    const intentionalCompleted = yield* Deferred.make<void>();
    const intentionalRequested = yield* Deferred.make<void>();
    const locked = yield* Deferred.make<void>();
    const finishOwner = yield* Deferred.make<void>();

    const mutex = makeRedisMutex({ adapter: test.adapter, id: "mutex", unlockId: "owner" });
    const owner = yield* Effect.scoped(
      Effect.gen(function* () {
        yield* mutex.lock;
        yield* Deferred.succeed(locked, undefined);
        yield* Deferred.await(beginIntentional);
        yield* Deferred.succeed(intentionalRequested, undefined);
        yield* Effect.if(action === "pass", {
          onFalse: () => mutex.unlock,
          onTrue: () => mutex.passLock("next-owner"),
        });
        yield* Deferred.succeed(intentionalCompleted, undefined);
        yield* Deferred.await(finishOwner);
      }),
    ).pipe(Effect.fork);

    yield* Deferred.await(locked);
    yield* TestClock.adjust("20 seconds");
    yield* Deferred.await(test.renewStarted);
    yield* Deferred.succeed(beginIntentional, undefined);
    yield* Deferred.await(intentionalRequested);
    yield* Effect.yieldNow();
    yield* Effect.yieldNow();

    const racedRenewal = yield* Deferred.isDone(test.intentionalStarted);

    yield* Deferred.succeed(test.allowRenew, undefined);
    yield* Deferred.succeed(finishOwner, undefined);

    const ownerExit = yield* Fiber.await(owner);

    expect(racedRenewal).toBe(false);
    expect(yield* Deferred.isDone(intentionalCompleted)).toBe(true);
    expect(Exit.isSuccess(ownerExit)).toBe(true);
  });

describe("RedisMutex cancellation", () => {
  it.effect("races the lease deadline against mailbox attachment and replay", () =>
    Effect.gen(function* () {
      const attachStarted = yield* Deferred.make<void>();
      const firstRejected = yield* Deferred.make<void>();
      const acquireAttempts = yield* Ref.make(0);

      const adapter: RedisSynchronizationAdapter = {
        atomicTransition: ({ arguments: args }) => {
          if (args[0] === "release") {
            return Effect.succeed(unlockedResult);
          }

          return Ref.modify(acquireAttempts, (attempts) => [attempts + 1, attempts + 1]).pipe(
            Effect.flatMap((attempt) => {
              if (attempt === 1) {
                return Deferred.succeed(firstRejected, undefined).pipe(
                  Effect.as(
                    JSON.stringify({
                      accepted: false,
                      reason: "already-held",
                      operationId: args[1],
                      now: 1000,
                      state: {
                        status: "locked",
                        acquisitionId: "existing-acquisition",
                        unlockId: "other-owner",
                        leaseUntil: 2000,
                      },
                    }),
                  ),
                );
              }

              return Effect.succeed(
                JSON.stringify({
                  accepted: true,
                  reason: "acquired",
                  operationId: args[1],
                  now: 2000,
                  state: {
                    status: "locked",
                    acquisitionId: args[3],
                    unlockId: args[2],
                    leaseUntil: 62_000,
                  },
                }),
              );
            }),
          );
        },
        mailbox: () => ({
          attach: Deferred.succeed(attachStarted, undefined).pipe(Effect.andThen(Effect.never)),
        }),
      };
      const mutex = makeRedisMutex({ adapter, id: "mutex", unlockId: "owner" });
      const acquisition = yield* mutex.unsafeAwaitLock.pipe(Effect.fork);

      yield* Deferred.await(firstRejected);
      yield* Deferred.await(attachStarted);
      yield* TestClock.adjust("1 second");
      yield* TestClock.adjust(MUTEX_LEASE_EXPIRY_JITTER);
      yield* Fiber.join(acquisition);
      yield* mutex.unlock;

      expect(yield* Ref.get(acquireAttempts)).toBe(2);
    }),
  );

  it.effect("releases an unsafe acquisition interrupted at its success boundary", () =>
    Effect.gen(function* () {
      const test = yield* makeBoundaryAdapter;
      const mutex = makeRedisMutex({ adapter: test.adapter, id: "mutex", unlockId: "owner" });
      const acquisition = yield* mutex.unsafeAwaitLock.pipe(Effect.fork);

      yield* Deferred.await(test.acquired);
      yield* Fiber.interruptFork(acquisition);
      yield* Effect.yieldNow();
      yield* Deferred.succeed(test.releaseAcquire, undefined);
      yield* Fiber.await(acquisition);

      expect(yield* Ref.get(test.releases)).toBe(1);
    }),
  );

  it.effect("registers scoped cleanup before observing an interruption", () =>
    Effect.gen(function* () {
      const test = yield* makeBoundaryAdapter;
      const mutex = makeRedisMutex({ adapter: test.adapter, id: "mutex", unlockId: "owner" });
      const owner = yield* Effect.scoped(mutex.lock.pipe(Effect.andThen(Effect.never))).pipe(
        Effect.fork,
      );

      yield* Deferred.await(test.acquired);
      yield* Fiber.interruptFork(owner);
      yield* Effect.yieldNow();
      yield* Deferred.succeed(test.releaseAcquire, undefined);
      yield* Fiber.await(owner);

      expect(yield* Ref.get(test.releases)).toBe(1);
    }),
  );

  it.effect("binds scoped renewals and cleanup to their acquisition id", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<ReadonlyArray<string>>>([]);
      const adapter: RedisSynchronizationAdapter = {
        atomicTransition: ({ arguments: args }) =>
          Ref.update(calls, (current) => [...current, args]).pipe(
            Effect.as(
              args[0] === "release"
                ? unlockedResult
                : JSON.stringify({
                    accepted: true,
                    reason: args[0],
                    operationId: args[1],
                    now: 1000,
                    state: {
                      status: "locked",
                      acquisitionId: args[3],
                      unlockId: args[2],
                      leaseUntil: 61_000,
                    },
                  }),
            ),
          ),
        mailbox: () => makeMailbox(),
      };
      const mutex = makeRedisMutex({ adapter, id: "mutex", unlockId: "owner" });

      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* mutex.lock;
          yield* TestClock.adjust("20 seconds");
          yield* Effect.yieldNow();
        }),
      );

      const transitions = yield* Ref.get(calls);
      const acquire = transitions.find(([action]) => action === "acquire");
      const renew = transitions.find(([action]) => action === "renew");
      const release = transitions.find(([action]) => action === "release");

      expect(acquire?.[3]).not.toBe("");
      expect(renew?.[3]).toBe(acquire?.[3]);
      expect(release?.[3]).toBe(acquire?.[3]);
    }),
  );

  it.effect("adopts a passed lock without acquiring and binds to its existing acquisition", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<ReadonlyArray<string>>>([]);
      const adapter: RedisSynchronizationAdapter = {
        atomicTransition: ({ arguments: args }) =>
          Ref.update(calls, (current) => [...current, args]).pipe(
            Effect.as(
              args[0] === "release"
                ? unlockedResult
                : JSON.stringify({
                    accepted: true,
                    reason: args[0],
                    operationId: args[1],
                    now: 1000,
                    state: {
                      status: "locked",
                      acquisitionId: "passed-acquisition",
                      unlockId: args[2],
                      leaseUntil: 61_000,
                    },
                  }),
            ),
          ),
        mailbox: () => makeMailbox(),
      };
      const mutex = makeRedisMutex({ adapter, id: "mutex", unlockId: "next-owner" });

      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* mutex.adopt;
          yield* TestClock.adjust("20 seconds");
          yield* Effect.yieldNow();
        }),
      );

      const transitions = yield* Ref.get(calls);
      const [adoption, renewal] = transitions.filter(([action]) => action === "renew");
      const release = transitions.find(([action]) => action === "release");

      expect(transitions.some(([action]) => action === "acquire")).toBe(false);
      expect(adoption?.[2]).toBe("next-owner");
      expect(adoption?.[3]).toBe("");
      expect(renewal?.[3]).toBe("passed-acquisition");
      expect(release?.[3]).toBe("passed-acquisition");
    }),
  );

  it.effect("fails to adopt a lock held under another unlock id", () =>
    Effect.gen(function* () {
      const releases = yield* Ref.make(0);
      const adapter: RedisSynchronizationAdapter = {
        atomicTransition: ({ arguments: args }) => {
          if (args[0] === "release") {
            return Ref.update(releases, (count) => count + 1).pipe(Effect.as(unlockedResult));
          }

          return Effect.succeed(
            JSON.stringify({
              accepted: false,
              reason: "not-owned",
              operationId: args[1],
              now: 1000,
              state: {
                status: "locked",
                acquisitionId: "other-acquisition",
                unlockId: "other-owner",
                leaseUntil: 61_000,
              },
            }),
          );
        },
        mailbox: () => makeMailbox(),
      };
      const mutex = makeRedisMutex({ adapter, id: "mutex", unlockId: "next-owner" });
      const error = yield* mutex.adopt.pipe(Effect.scoped, Effect.flip);

      expect(error._tag).toBe("MutexLockNotOwnedError");
      expect(yield* Ref.get(releases)).toBe(0);
    }),
  );

  it.effect("interrupts the scoped owner once renewal retries exhaust the schedule", () =>
    Effect.gen(function* () {
      const entered = yield* Deferred.make<void>();
      const releases = yield* Ref.make(0);
      const renewals = yield* Ref.make(0);

      const adapter: RedisSynchronizationAdapter = {
        atomicTransition: ({ arguments: args }) => {
          if (args[0] === "renew") {
            return Ref.update(renewals, (count) => count + 1).pipe(
              Effect.andThen(
                Effect.fail(redisConnectionError("Renewal unavailable.", new Error("offline"))),
              ),
            );
          }
          if (args[0] === "release") {
            return Ref.update(releases, (count) => count + 1).pipe(Effect.as(unlockedResult));
          }
          return Effect.succeed(lockedResult);
        },
        mailbox: () => makeMailbox(),
      };
      const mutex = makeRedisMutex({ adapter, id: "mutex", unlockId: "owner" });
      const owner = yield* Effect.scoped(
        Effect.gen(function* () {
          yield* mutex.lock;
          yield* Deferred.succeed(entered, undefined);
          return yield* Effect.never;
        }),
      ).pipe(Effect.fork);

      yield* Deferred.await(entered);
      yield* TestClock.adjust("20 seconds");
      yield* TestClock.adjust("20 seconds");
      yield* Fiber.await(owner);

      expect(yield* Ref.get(renewals)).toBe(5);
      expect(yield* Ref.get(releases)).toBe(1);
    }),
  );

  it.effect("keeps the scoped owner alive when a renewal failure recovers on retry", () =>
    Effect.gen(function* () {
      const entered = yield* Deferred.make<void>();
      const finishOwner = yield* Deferred.make<void>();
      const renewals = yield* Ref.make(0);

      const adapter: RedisSynchronizationAdapter = {
        atomicTransition: ({ arguments: args }) => {
          if (args[0] === "renew") {
            return Ref.modify(renewals, (count) => [count + 1, count + 1]).pipe(
              Effect.flatMap((attempt) =>
                attempt === 1
                  ? Effect.fail(redisConnectionError("Renewal unavailable.", new Error("offline")))
                  : Effect.succeed(lockedResult),
              ),
            );
          }
          if (args[0] === "release") {
            return Effect.succeed(unlockedResult);
          }
          return Effect.succeed(lockedResult);
        },
        mailbox: () => makeMailbox(),
      };
      const mutex = makeRedisMutex({ adapter, id: "mutex", unlockId: "owner" });
      const owner = yield* Effect.scoped(
        Effect.gen(function* () {
          yield* mutex.lock;
          yield* Deferred.succeed(entered, undefined);
          return yield* Deferred.await(finishOwner);
        }),
      ).pipe(Effect.fork);

      yield* Deferred.await(entered);
      yield* TestClock.adjust("20 seconds");
      yield* TestClock.adjust("5 seconds");

      expect(yield* Ref.get(renewals)).toBe(2);
      expect(Option.isNone(yield* Fiber.poll(owner))).toBe(true);

      yield* Deferred.succeed(finishOwner, undefined);

      expect(Exit.isSuccess(yield* Fiber.await(owner))).toBe(true);
    }),
  );

  it.effect("interrupts the scoped owner without retrying when the lease is not owned", () =>
    Effect.gen(function* () {
      const entered = yield* Deferred.make<void>();
      const renewals = yield* Ref.make(0);

      const notOwnedResult = JSON.stringify({
        accepted: false,
        reason: "not-owned",
        operationId: "operation",
        now: 21_000,
        state: {
          status: "unlocked",
          acquisitionId: null,
          unlockId: null,
          leaseUntil: null,
        },
      });
      const adapter: RedisSynchronizationAdapter = {
        atomicTransition: ({ arguments: args }) => {
          if (args[0] === "renew") {
            return Ref.update(renewals, (count) => count + 1).pipe(Effect.as(notOwnedResult));
          }
          if (args[0] === "release") {
            return Effect.succeed(unlockedResult);
          }
          return Effect.succeed(lockedResult);
        },
        mailbox: () => makeMailbox(),
      };
      const mutex = makeRedisMutex({ adapter, id: "mutex", unlockId: "owner" });
      const owner = yield* Effect.scoped(
        Effect.gen(function* () {
          yield* mutex.lock;
          yield* Deferred.succeed(entered, undefined);
          return yield* Effect.never;
        }),
      ).pipe(Effect.fork);

      yield* Deferred.await(entered);
      yield* TestClock.adjust("20 seconds");
      yield* Fiber.await(owner);

      expect(yield* Ref.get(renewals)).toBe(1);
    }),
  );

  it.effect("breaks a lock with a transition that claims no acquisition", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<ReadonlyArray<string>>>([]);
      const adapter: RedisSynchronizationAdapter = {
        atomicTransition: ({ arguments: args }) =>
          Ref.update(calls, (current) => [...current, args]).pipe(Effect.as(unlockedResult)),
        mailbox: () => makeMailbox(),
      };
      const mutex = makeRedisMutex({ adapter, id: "mutex", unlockId: "sweeper" });

      yield* mutex.forceRelease;

      const [transition] = yield* Ref.get(calls);

      expect(transition?.[0]).toBe("break");
      expect(transition?.[3]).toBe("");
    }),
  );

  it.effect("reads the lease that holds the lock without claiming it", () =>
    Effect.gen(function* () {
      const results = yield* Ref.make([lockedResult, unlockedResult]);
      const calls = yield* Ref.make<ReadonlyArray<ReadonlyArray<string>>>([]);

      const adapter: RedisSynchronizationAdapter = {
        atomicTransition: ({ arguments: args }) =>
          Ref.update(calls, (current) => [...current, args]).pipe(
            Effect.zipRight(
              Ref.modify(results, ([next = unlockedResult, ...rest]) => [next, rest] as const),
            ),
          ),
        mailbox: () => makeMailbox(),
      };
      const mutex = makeRedisMutex({ adapter, id: "mutex", unlockId: "sweeper" });

      expect(yield* mutex.lease).toStrictEqual(
        Option.some({ acquisitionId: "acquisition", leaseUntil: 61_000, unlockId: "owner" }),
      );
      expect(yield* mutex.lease).toStrictEqual(Option.none());
      expect((yield* Ref.get(calls)).map((args) => args[0])).toStrictEqual(["probe", "probe"]);
    }),
  );

  it.effect("names the observed lease when it breaks the lock only if that lease holds it", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<ReadonlyArray<string>>>([]);
      const adapter: RedisSynchronizationAdapter = {
        atomicTransition: ({ arguments: args }) =>
          Ref.update(calls, (current) => [...current, args]).pipe(
            Effect.as(JSON.stringify({ ...JSON.parse(unlockedResult), reason: "broken" })),
          ),
        mailbox: () => makeMailbox(),
      };
      const mutex = makeRedisMutex({ adapter, id: "mutex", unlockId: "sweeper" });

      const outcome = yield* mutex.breakIfHeldBy({
        acquisitionId: "acquisition-dead",
        leaseUntil: 61_000,
        unlockId: "dead-run",
      });
      const [transition] = yield* Ref.get(calls);

      expect(outcome).toBe("broken");
      expect(transition?.[0]).toBe("break-held");
      expect(transition?.slice(2, 5)).toStrictEqual(["dead-run", "acquisition-dead", ""]);
      expect(transition?.[7]).toBe("61000");
    }),
  );

  it.effect("reports a lock held by another lease as held and an open one as unlocked", () =>
    Effect.gen(function* () {
      const reasons = yield* Ref.make(["held", "unlocked"]);
      const adapter: RedisSynchronizationAdapter = {
        atomicTransition: () =>
          Ref.modify(reasons, ([reason = "unlocked", ...rest]) => [reason, rest] as const).pipe(
            Effect.map((reason) =>
              JSON.stringify({ ...JSON.parse(lockedResult), accepted: false, reason }),
            ),
          ),
        mailbox: () => makeMailbox(),
      };
      const mutex = makeRedisMutex({ adapter, id: "mutex", unlockId: "sweeper" });
      const observed = { acquisitionId: "acquisition-dead", leaseUntil: 1, unlockId: "dead-run" };

      expect(yield* mutex.breakIfHeldBy(observed)).toBe("held");
      expect(yield* mutex.breakIfHeldBy(observed)).toBe("unlocked");
    }),
  );

  it.effect("serializes an explicit unlock behind an in-flight scoped renewal", () =>
    assertIntentionalTransitionIsSerialized("release"),
  );

  it.effect("serializes an explicit pass behind an in-flight scoped renewal", () =>
    assertIntentionalTransitionIsSerialized("pass"),
  );

  it.effect("keeps scoped renewal active when an explicit unlock fails", () =>
    Effect.gen(function* () {
      const acquired = yield* Deferred.make<void>();
      const finishOwner = yield* Deferred.make<void>();
      const releaseAttempts = yield* Ref.make(0);
      const renewals = yield* Ref.make(0);
      const unlockFailed = yield* Deferred.make<boolean>();

      const adapter: RedisSynchronizationAdapter = {
        atomicTransition: ({ arguments: args }) => {
          if (args[0] === "renew") {
            return Ref.update(renewals, (count) => count + 1).pipe(Effect.as(lockedResult));
          }

          if (args[0] === "release") {
            return Ref.modify(releaseAttempts, (attempts) => [attempts + 1, attempts + 1]).pipe(
              Effect.flatMap((attempt) =>
                attempt === 1
                  ? Effect.fail(
                      redisConnectionError("Explicit unlock unavailable.", new Error("offline")),
                    )
                  : Effect.succeed(unlockedResult),
              ),
            );
          }

          return Effect.succeed(lockedResult);
        },
        mailbox: () => makeMailbox(),
      };
      const mutex = makeRedisMutex({ adapter, id: "mutex", unlockId: "owner" });
      const owner = yield* Effect.scoped(
        Effect.gen(function* () {
          yield* mutex.lock;
          yield* Deferred.succeed(acquired, undefined);
          const failed = yield* mutex.unlock.pipe(
            Effect.match({
              onFailure: () => true,
              onSuccess: () => false,
            }),
          );

          yield* Deferred.succeed(unlockFailed, failed);
          yield* Deferred.await(finishOwner);
        }),
      ).pipe(Effect.fork);

      yield* Deferred.await(acquired);
      expect(yield* Deferred.await(unlockFailed)).toBe(true);

      yield* TestClock.adjust("20 seconds");
      yield* TestClock.adjust("20 seconds");

      expect(yield* Ref.get(renewals)).toBe(2);

      yield* Deferred.succeed(finishOwner, undefined);

      expect(Exit.isSuccess(yield* Fiber.await(owner))).toBe(true);
      expect(yield* Ref.get(releaseAttempts)).toBe(2);
    }),
  );
});
