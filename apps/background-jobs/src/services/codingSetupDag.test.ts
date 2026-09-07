import { describe, expect, it } from "@effect/vitest";
import { Cause, Chunk, Deferred, Effect, Exit, Fiber, Ref, Schema, TestClock } from "effect";
import { executeSetupDag } from "./codingSetupDag";

class SetupFailure extends Schema.TaggedError<SetupFailure>()("SetupFailure", {}) {}

describe("coding setup dependency DAG", () => {
  it.effect("starts independent nodes together", () =>
    Effect.gen(function* () {
      const firstStarted = yield* Deferred.make<void>();
      const secondStarted = yield* Deferred.make<void>();

      const exit = yield* executeSetupDag([
        {
          id: "first",
          dependencies: [],
          run: Deferred.succeed(firstStarted, undefined).pipe(
            Effect.zipRight(Deferred.await(secondStarted)),
          ),
        },
        {
          id: "second",
          dependencies: [],
          run: Deferred.succeed(secondStarted, undefined).pipe(
            Effect.zipRight(Deferred.await(firstStarted)),
          ),
        },
      ]).pipe(Effect.exit);

      expect(exit).toEqual(Exit.void);
    }),
  );

  it.effect("starts ready dependents while an unrelated branch remains unfinished", () =>
    Effect.gen(function* () {
      const dependentStarted = yield* Deferred.make<void>();
      const fastFinished = yield* Ref.make(false);

      const exit = yield* executeSetupDag([
        { id: "slow", dependencies: [], run: Deferred.await(dependentStarted) },
        {
          id: "dependent",
          dependencies: ["fast"],
          run: Ref.get(fastFinished).pipe(
            Effect.tap((finished) => Effect.sync(() => expect(finished).toBe(true))),
            Effect.zipRight(Deferred.succeed(dependentStarted, undefined)),
            Effect.asVoid,
          ),
        },
        { id: "fast", dependencies: [], run: Ref.set(fastFinished, true) },
      ]).pipe(Effect.exit);

      expect(exit).toEqual(Exit.void);
    }),
  );

  it.effect("waits for every dependency before starting a join", () =>
    Effect.gen(function* () {
      const finished = yield* Ref.make<ReadonlyArray<string>>([]);
      const joined = yield* Deferred.make<ReadonlyArray<string>>();

      const pending = yield* executeSetupDag([
        {
          id: "join",
          dependencies: ["one", "two"],
          run: Ref.get(finished).pipe(
            Effect.flatMap((ids) => Deferred.succeed(joined, ids)),
            Effect.asVoid,
          ),
        },
        {
          id: "one",
          dependencies: [],
          run: Effect.sleep("1 second").pipe(
            Effect.zipRight(Ref.update(finished, (ids) => [...ids, "one"])),
          ),
        },
        {
          id: "two",
          dependencies: [],
          run: Effect.sleep("2 seconds").pipe(
            Effect.zipRight(Ref.update(finished, (ids) => [...ids, "two"])),
          ),
        },
      ]).pipe(Effect.fork);
      yield* TestClock.adjust("1 second");
      expect(yield* Deferred.isDone(joined)).toBe(false);
      yield* TestClock.adjust("1 second");
      yield* Fiber.join(pending);

      expect(yield* Deferred.await(joined)).toEqual(["one", "two"]);
    }),
  );

  it.effect("limits active operations to four without waiting dependents consuming permits", () =>
    Effect.gen(function* () {
      const active = yield* Ref.make(0);
      const maximum = yield* Ref.make(0);
      const completed = yield* Ref.make(0);

      const roots = Array.from({ length: 10 }, (_, index) => ({
        id: `root-${index}`,
        dependencies: [],
        run: Effect.acquireUseRelease(
          Ref.updateAndGet(active, (count) => count + 1).pipe(
            Effect.tap((count) => Ref.update(maximum, (previous) => Math.max(previous, count))),
          ),
          () => Effect.sleep("1 second"),
          () => Ref.update(active, (count) => count - 1),
        ).pipe(Effect.zipRight(Ref.update(completed, (count) => count + 1))),
      }));
      const dependents = roots.map(({ id }) => ({
        id: `dependent-${id}`,
        dependencies: [id],
        run: Effect.void,
      }));
      const pending = yield* executeSetupDag([...dependents, ...roots]).pipe(Effect.fork);
      yield* TestClock.adjust("3 seconds");
      yield* Fiber.join(pending);

      expect(yield* Ref.get(maximum)).toBe(4);
      expect(yield* Ref.get(active)).toBe(0);
      expect(yield* Ref.get(completed)).toBe(10);
    }),
  );

  it.effect("fails fast, prevents downstream work, and finalizes interrupted siblings", () =>
    Effect.gen(function* () {
      const siblingStarted = yield* Deferred.make<void>();
      const finalized = yield* Ref.make(false);
      const downstreamRan = yield* Ref.make(false);

      const failure = new SetupFailure();

      const exit = yield* executeSetupDag([
        {
          id: "sibling",
          dependencies: [],
          run: Effect.acquireUseRelease(
            Deferred.succeed(siblingStarted, undefined),
            () => Effect.never,
            () => Ref.set(finalized, true),
          ),
        },
        {
          id: "failure",
          dependencies: [],
          run: Deferred.await(siblingStarted).pipe(Effect.zipRight(Effect.fail(failure))),
        },
        { id: "downstream", dependencies: ["failure"], run: Ref.set(downstreamRan, true) },
      ]).pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      if (Exit.isFailure(exit))
        expect(Chunk.toReadonlyArray(Cause.failures(exit.cause))).toEqual([failure]);
      expect(yield* Ref.get(finalized)).toBe(true);
      expect(yield* Ref.get(downstreamRan)).toBe(false);
    }),
  );

  it.effect("external interruption finalizes active operations", () =>
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>();
      const finalized = yield* Ref.make(false);

      const pending = yield* executeSetupDag([
        {
          id: "active",
          dependencies: [],
          run: Effect.acquireUseRelease(
            Deferred.succeed(started, undefined),
            () => Effect.never,
            () => Ref.set(finalized, true),
          ),
        },
      ]).pipe(Effect.fork);
      yield* Deferred.await(started);
      yield* Fiber.interrupt(pending);

      expect(yield* Ref.get(finalized)).toBe(true);
    }),
  );

  it.effect("rejects duplicate, missing, and cyclic dependencies before any node runs", () =>
    Effect.gen(function* () {
      const runs = yield* Ref.make(0);

      yield* Effect.forEach(
        [
          [
            { id: "duplicate", dependencies: [] },
            { id: "duplicate", dependencies: [] },
          ],
          [{ id: "missing", dependencies: ["unknown"] }],
          [
            { id: "first", dependencies: ["second"] },
            { id: "second", dependencies: ["first"] },
          ],
          [{ id: "self", dependencies: ["self"] }],
          [
            { id: "valid", dependencies: [] },
            { id: "self", dependencies: ["self"] },
          ],
        ],
        (nodes) =>
          Effect.gen(function* () {
            const exit = yield* executeSetupDag(
              nodes.map((node) => ({ ...node, run: Ref.update(runs, (count) => count + 1) })),
            ).pipe(Effect.exit);

            expect(Exit.isFailure(exit)).toBe(true);
            if (Exit.isFailure(exit)) expect(Cause.isDie(exit.cause)).toBe(true);
          }),
      );
      expect(yield* Ref.get(runs)).toBe(0);
    }),
  );

  it.effect("accepts an empty setup DAG", () =>
    executeSetupDag([]).pipe(
      Effect.exit,
      Effect.tap((exit) => Effect.sync(() => expect(exit).toEqual(Exit.void))),
    ),
  );
});

it.effect("queued image pulls leave execution capacity for scripts", () =>
  Effect.gen(function* () {
    const scriptStarted = yield* Deferred.make<void>();
    const active = yield* Ref.make(0);
    const maximum = yield* Ref.make(0);

    const images = Array.from({ length: 8 }, (_, index) => ({
      id: `image:${index}`,
      dependencies: [],
      resource: "docker-pull" as const,
      run: Effect.acquireUseRelease(
        Ref.updateAndGet(active, (value) => value + 1).pipe(
          Effect.tap((value) => Ref.update(maximum, (previous) => Math.max(previous, value))),
        ),
        () => Deferred.await(scriptStarted),
        () => Ref.update(active, (value) => value - 1),
      ),
    }));

    yield* executeSetupDag([
      ...images,
      {
        id: "script",
        dependencies: [],
        run: Deferred.succeed(scriptStarted, undefined).pipe(Effect.asVoid),
      },
    ]);
    expect(yield* Ref.get(maximum)).toBeLessThanOrEqual(2);
    expect(yield* Ref.get(active)).toBe(0);
  }),
);
