import { it } from "@effect/vitest";
import {
  Duration,
  Effect,
  Fiber,
  FiberRef,
  FiberSet,
  Option,
  Ref,
  Runtime,
  TestClock,
  type Tracer,
} from "effect";
import { describe, expect, test } from "vitest";
import { CurrentProduct } from "#product";
import {
  DEFERRED_SHUTDOWN_GRACE_PERIOD,
  defer,
  deferredJobStore,
  drainDeferredFibers,
  withDeferredStore,
} from "./defer";

describe("defer", () => {
  test("queues effects after the fiber resumes from a callback outside the store", async () => {
    const deferred: Effect.Effect<unknown, unknown, never>[] = [];
    const ran: string[] = [];
    const resumeOutsideStore = Effect.async<void>((resume) => {
      deferredJobStore.exit(() => setTimeout(() => resume(Effect.void), 0));
    });

    await deferredJobStore.run(deferred, () =>
      Effect.runPromise(
        withDeferredStore(
          Effect.gen(function* () {
            yield* resumeOutsideStore;
            yield* defer(Effect.sync(() => ran.push("deferred")));
          }),
        ),
      ),
    );

    expect(ran).toEqual([]);
    expect(deferred).toHaveLength(1);
  });

  test("retains the registering mutation product after its fiber ends", async () => {
    const deferred: Effect.Effect<unknown, unknown, never>[] = [];
    const captured: string[] = [];
    await deferredJobStore.run(deferred, () =>
      Effect.runPromise(
        defer(
          FiberRef.get(CurrentProduct).pipe(
            Effect.tap((value) => Effect.sync(() => captured.push(value))),
          ),
        ).pipe(Effect.locally(CurrentProduct, "pwa")),
      ),
    );
    await Effect.runPromise(Effect.all(deferred).pipe(Effect.locally(CurrentProduct, "web")));
    expect(captured).toEqual(["pwa"]);
  });

  test("links post-commit spans to the span that registered them", async () => {
    const deferred: Effect.Effect<void, unknown, never>[] = [];

    await Effect.gen(function* () {
      const mutatorSpan = yield* Ref.make<Option.Option<Tracer.Span>>(Option.none());
      const scheduledSpan = yield* Ref.make<Option.Option<Tracer.Span>>(Option.none());
      const runtime = yield* Effect.runtime<never>();

      const scheduled = Effect.gen(function* () {
        yield* Ref.set(scheduledSpan, Option.some(yield* Effect.currentSpan));
      }).pipe(Effect.withSpan("deferred.schedule"));

      yield* Effect.promise(() =>
        deferredJobStore.run(deferred, () =>
          Runtime.runPromise(runtime)(
            Effect.gen(function* () {
              yield* Ref.set(mutatorSpan, Option.some(yield* Effect.currentSpan));
              yield* defer(scheduled);
            }).pipe(Effect.withSpan("zero.mutate.example")),
          ),
        ),
      );
      yield* Effect.all(deferred);

      const mutator = Option.getOrThrow(yield* Ref.get(mutatorSpan));
      const deferredSchedule = Option.getOrThrow(yield* Ref.get(scheduledSpan));

      expect(deferredSchedule.links).toEqual([
        expect.objectContaining({
          span: expect.objectContaining({
            spanId: mutator.spanId,
            traceId: mutator.traceId,
          }),
        }),
      ]);
    }).pipe(Effect.runPromise);
  });
});

describe("drainDeferredFibers", () => {
  it.effect("waits for deferred fibers to complete", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const completed = yield* Ref.make(false);
        const fibers = yield* FiberSet.make<void, never>();

        yield* FiberSet.run(
          fibers,
          Effect.sleep(Duration.seconds(1)).pipe(Effect.andThen(Ref.set(completed, true))),
        );
        const drain = yield* drainDeferredFibers(fibers).pipe(Effect.fork);

        yield* TestClock.adjust(Duration.seconds(1));
        yield* Fiber.join(drain);

        expect(yield* Ref.get(completed)).toBe(true);
      }),
    ),
  );

  it.effect("interrupts deferred fibers after the shutdown grace period", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const interrupted = yield* Ref.make(false);
        const fibers = yield* FiberSet.make<void, never>();

        yield* FiberSet.run(
          fibers,
          Effect.never.pipe(Effect.onInterrupt(() => Ref.set(interrupted, true))),
        );
        const drain = yield* drainDeferredFibers(fibers).pipe(Effect.fork);

        yield* TestClock.adjust(DEFERRED_SHUTDOWN_GRACE_PERIOD);
        yield* Fiber.join(drain);

        expect(yield* Ref.get(interrupted)).toBe(true);
        expect(yield* FiberSet.size(fibers)).toBe(0);
      }),
    ),
  );
});
