import type { AnalyticsService } from "@reintersect/effect/services";
import type { ServerZeroMutatorRunner } from "@reintersect/zero/server";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { TransactionService } from "@reintersect/effect/clientServices";
import { CONNECT_WAKE_CHANNEL, CONNECT_WAKE_TIMEOUT } from "@reintersect/effect/services/connect";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { defer } from "@reintersect/effect/utils";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { createAllDbsLayer, runMutator } from "@reintersect/zero/test";
import {
  Array,
  ConfigProvider,
  Deferred,
  Effect,
  Exit,
  Fiber,
  Option,
  Ref,
  Runtime,
  Schema,
  TestClock,
} from "effect";
import { defineServerEffectMutator } from "./server";

interface WakeProbe {
  readonly wakes: Ref.Ref<ReadonlyArray<string>>;
  readonly woken: Deferred.Deferred<void>;
}

class MutatorRejected extends Schema.TaggedError<MutatorRejected>()("MutatorRejected", {
  rejection: Schema.Defect,
}) {}

const CTX = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const UNUSABLE_REDIS_CLIENTS = [
  { fault: "has no connection", client: {} },
  {
    fault: "throws on publish",
    client: {
      getConnection: {
        publish: () => {
          throw new Error("Redis is gone");
        },
      },
    },
  },
  {
    fault: "rejects the publish",
    client: { getConnection: { publish: () => Promise.reject(new Error("Redis is gone")) } },
  },
] as const;

const teamDescription = Effect.flatMap(PrismaService, (db) =>
  db.team.findUniqueOrThrow({
    where: { id: ALL_HANDS_TEAM_ID },
    select: { description: true },
  }),
).pipe(Effect.map(({ description }) => description));

const describeTeam = (insideTransaction: Effect.Effect<void> = Effect.void) =>
  defineServerEffectMutator(
    Schema.Struct({ description: Schema.String, refused: Schema.Boolean }),
    Effect.fn("ServerZero.test.describeTeam")(function* ({ args: { description, refused } }) {
      const tx = yield* TransactionService;

      yield* tx.mutate.team.update({ id: ALL_HANDS_TEAM_ID, description });
      yield* insideTransaction;
      yield* Effect.when(
        Effect.fail(
          new InvalidArgumentException({ argumentName: "description", message: "Refused" }),
        ),
        () => refused,
      );
    }),
  );

const makeWakeProbe = Effect.all({
  wakes: Ref.make<ReadonlyArray<string>>([]),
  woken: Deferred.make<void>(),
});

const withRedis =
  (client: unknown) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.provideService(effect, RedisClientService, client as never);

const recordingWakes = ({ wakes, woken }: WakeProbe) => ({
  getConnection: {
    publish: (channel: string) =>
      Effect.runPromise(
        Ref.update(wakes, Array.append(channel)).pipe(
          Effect.zipRight(Deferred.succeed(woken, undefined)),
          Effect.as(1),
        ),
      ),
  },
});

const settle = Effect.forEach(Array.range(1, 20), () => Effect.yieldNow(), { discard: true });

describe("ServerZero", () => {
  it.effect("preserves a quote rejection through the server adapter", () =>
    Effect.gen(function* () {
      const context = yield* Effect.context<AnalyticsService>();

      const error = new InvalidArgumentException({
        argumentName: "content",
        message: "The quoted text has changed. Select it again.",
      });
      const mutator = defineServerEffectMutator(Schema.Struct({}), () => Effect.fail(error));
      const run = mutator.fn as ServerZeroMutatorRunner<
        Record<string, never>,
        unknown,
        AnalyticsService
      >;

      const { rejection } = yield* Effect.tryPromise({
        try: () =>
          run(
            {
              args: {},
              ctx: {},
              tx: {
                location: "server",
                clientID: "client",
                mutationID: 1,
                reason: "authoritative",
                mutate: {},
              } as never,
            },
            { context, configProvider: ConfigProvider.fromMap(new Map()) },
          ),
        catch: (rejected) => new MutatorRejected({ rejection: rejected }),
      }).pipe(Effect.flip);

      expect(rejection).toMatchObject({
        message: error.message,
        details: { _tag: error._tag, argumentName: "content", message: error.message },
      });
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("waits only for the current test mutation's deferred effects", () =>
    Effect.gen(function* () {
      const firstStarted = yield* Deferred.make<void>();
      const secondStarted = yield* Deferred.make<void>();
      const releaseFirst = yield* Deferred.make<void>();
      const releaseSecond = yield* Deferred.make<void>();

      const started = { first: firstStarted, second: secondStarted };
      const releases = { first: releaseFirst, second: releaseSecond };

      const mutator = defineServerEffectMutator(
        Schema.Struct({ key: Schema.Literal("first", "second") }),
        Effect.fn("ServerZero.test.defer")(function* ({ args: { key } }) {
          yield* defer(
            Deferred.succeed(started[key], undefined).pipe(
              Effect.andThen(Deferred.await(releases[key])),
            ),
          );
        }),
      );
      const ctx = {
        memberId: BRUNO_MEMBER_ID,
        orgId: REINTERSECT_ORG_ID,
        userId: BRUNO_USER_ID,
      };

      const firstFiber = yield* runMutator(mutator, {
        args: { key: "first" },
        ctx,
      }).pipe(Effect.fork);
      yield* Deferred.await(firstStarted);

      const secondFiber = yield* runMutator(mutator, {
        args: { key: "second" },
        ctx,
      }).pipe(Effect.fork);
      yield* Deferred.await(secondStarted);

      yield* Deferred.succeed(releaseFirst, undefined);
      yield* Fiber.join(firstFiber);

      expect(Option.isNone(yield* Fiber.poll(secondFiber))).toBe(true);

      yield* Deferred.succeed(releaseSecond, undefined);
      yield* Fiber.join(secondFiber);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: false }))),
  );

  it.effect("wakes the Connect drain once, after the mutation has committed", () =>
    Effect.gen(function* () {
      const probe = yield* makeWakeProbe;
      const wokenInsideTransaction = yield* Ref.make(Option.none<ReadonlyArray<string>>());

      yield* runMutator(
        describeTeam(
          Ref.get(probe.wakes).pipe(
            Effect.flatMap((wakes) => Ref.set(wokenInsideTransaction, Option.some(wakes))),
          ),
        ),
        { args: { description: "Committed before the wake", refused: false }, ctx: CTX },
      ).pipe(withRedis(recordingWakes(probe)));
      yield* Deferred.await(probe.woken);
      yield* settle;

      expect(yield* Ref.get(wokenInsideTransaction)).toEqual(Option.some([]));
      expect(yield* Ref.get(probe.wakes)).toEqual([CONNECT_WAKE_CHANNEL]);
      expect(yield* teamDescription).toBe("Committed before the wake");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("wakes nothing when the mutation rolls back", () =>
    Effect.gen(function* () {
      const probe = yield* makeWakeProbe;
      const before = yield* teamDescription;

      const exit = yield* runMutator(describeTeam(), {
        args: { description: "Never committed", refused: true },
        ctx: CTX,
      }).pipe(withRedis(recordingWakes(probe)), Effect.exit);
      yield* settle;

      expect(Exit.isFailure(exit)).toBe(true);
      expect(yield* teamDescription).toBe(before);
      expect(yield* Ref.get(probe.wakes)).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect.each(UNUSABLE_REDIS_CLIENTS)(
    "commits and succeeds when the Redis client $fault",
    ({ client }) =>
      Effect.gen(function* () {
        const exit = yield* runMutator(describeTeam(), {
          args: { description: "Committed without a wake", refused: false },
          ctx: CTX,
        }).pipe(withRedis(client), Effect.exit);

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(yield* teamDescription).toBe("Committed without a wake");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("does not wait for a wake that never resolves", () =>
    Effect.gen(function* () {
      const publishStarted = yield* Deferred.make<void>();
      const runtime = yield* Effect.runtime();

      const exit = yield* runMutator(describeTeam(), {
        args: { description: "Committed while Redis hangs", refused: false },
        ctx: CTX,
      }).pipe(
        withRedis({
          getConnection: {
            publish: () =>
              Deferred.succeed(publishStarted, undefined)
                .pipe(Runtime.runPromise(runtime))
                .then(() => new Promise<number>(() => undefined)),
          },
        }),
        Effect.exit,
      );
      const description = yield* teamDescription;

      yield* Deferred.await(publishStarted);
      yield* TestClock.adjust(CONNECT_WAKE_TIMEOUT);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(description).toBe("Committed while Redis hangs");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
