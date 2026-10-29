import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Clock, Duration, Effect, Option, Ref } from "effect";
import {
  STORY_COLLAB_LEASE_MARGIN,
  STORY_COLLAB_LEASE_RENEW_INTERVAL,
  STORY_COLLAB_LEASE_TTL,
} from "#collab/config";
import { StoryNotOwnerError } from "#collab/types";

const ACQUIRE_LEASE_SCRIPT = `
if redis.call("SET", KEYS[1], ARGV[1], "NX", "PX", ARGV[2]) then return 1 end
if redis.call("GET", KEYS[1]) == ARGV[1] then redis.call("PEXPIRE", KEYS[1], ARGV[2]) return 1 end
return 0
`;

const RENEW_LEASE_SCRIPT = `
if redis.call("GET", KEYS[1]) == ARGV[1] then redis.call("PEXPIRE", KEYS[1], ARGV[2]) return 1 end
return 0
`;

const RELEASE_LEASE_SCRIPT = `
if redis.call("GET", KEYS[1]) == ARGV[1] then redis.call("DEL", KEYS[1]) return 1 end
return 0
`;

const LEASE_TTL_MILLIS = Duration.toMillis(STORY_COLLAB_LEASE_TTL);

export const LEASE_VALIDITY = Duration.subtract(STORY_COLLAB_LEASE_TTL, STORY_COLLAB_LEASE_MARGIN);

export interface LeaseClock {
  readonly validUntil: bigint;
}

export const LeaseClock = {
  fromRenewStart: (renewStart: bigint) => ({
    validUntil: renewStart + Duration.unsafeToNanos(LEASE_VALIDITY),
  }),
  isValid: (clock: LeaseClock, now: bigint) => now < clock.validUntil,
};

export interface StoryLeaseOptions {
  readonly storyId: string;
  readonly replicaKey: string;
}

export const storyLeaseKey = (storyId: string) => `reintersect::collab::lease::${storyId}`;

export class StoryLease extends Effect.Service<StoryLease>()(
  "@reintersect/backend/collab/StoryLease",
  {
    effect: Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const connection = redis.getConnection;

      const runLeaseScript = (script: string, args: ReadonlyArray<string | number>) =>
        Effect.tryPromise({
          try: () => connection.eval(script, 1, ...args),
          catch: (error) =>
            new RedisError({
              cause: new RedisGenericCause({
                message: "Failed to run the story lease script.",
                originalError: Option.some(error),
              }),
            }),
        }).pipe(Effect.map((result) => result === 1));

      const grant = Effect.fn("StoryLease.grant")(function* (
        script: string,
        { storyId, replicaKey }: StoryLeaseOptions,
      ) {
        yield* Effect.annotateCurrentSpan({ storyId, replicaKey });

        const renewStart = yield* Clock.currentTimeNanos;
        const granted = yield* runLeaseScript(script, [
          storyLeaseKey(storyId),
          replicaKey,
          LEASE_TTL_MILLIS,
        ]);

        return Option.liftPredicate(LeaseClock.fromRenewStart(renewStart), () => granted);
      });

      return {
        acquire: Effect.fn("StoryLease.acquire")((options: StoryLeaseOptions) =>
          grant(ACQUIRE_LEASE_SCRIPT, options),
        ),
        renew: Effect.fn("StoryLease.renew")((options: StoryLeaseOptions) =>
          grant(RENEW_LEASE_SCRIPT, options),
        ),
        release: Effect.fn("StoryLease.release")(function* ({
          storyId,
          replicaKey,
        }: StoryLeaseOptions) {
          yield* Effect.annotateCurrentSpan({ storyId, replicaKey });

          return yield* runLeaseScript(RELEASE_LEASE_SCRIPT, [storyLeaseKey(storyId), replicaKey]);
        }),
        holder: Effect.fn("StoryLease.holder")(function* (storyId: string) {
          yield* Effect.annotateCurrentSpan({ storyId });

          return yield* redis.get(storyLeaseKey(storyId)).pipe(Effect.map(Option.fromNullable));
        }),
      };
    }),
  },
) {}

export interface HoldLeaseOptions extends StoryLeaseOptions {
  readonly lease: LeaseClock;
}

const renewInto = Effect.fn("StoryLease.renewInto")(function* (
  held: Ref.Ref<LeaseClock>,
  { storyId, replicaKey }: StoryLeaseOptions,
) {
  const lease = yield* StoryLease;

  return yield* lease.renew({ storyId, replicaKey }).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(new StoryNotOwnerError({ storyId })),
        onSome: (renewed) => Ref.set(held, renewed),
      }),
    ),
    Effect.catchTag("RedisError", () =>
      Effect.logWarning("Couldn't renew a story lease while taking the story over", { storyId }),
    ),
    Effect.delay(STORY_COLLAB_LEASE_RENEW_INTERVAL),
    Effect.forever,
  );
}, Effect.interruptible);

export const whileHoldingLease = Effect.fn("StoryLease.whileHolding")(function* <A, E, R>(
  options: HoldLeaseOptions,
  effect: Effect.Effect<A, E, R>,
) {
  const held = yield* Ref.make(options.lease);
  const value = yield* Effect.raceFirst(effect, renewInto(held, options));

  return { value, lease: yield* Ref.get(held) };
});
