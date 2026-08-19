import { Effect, Option, Ref, Runtime, type Tracer } from "effect";
import { describe, expect, test } from "vitest";
import { defer, deferredJobStore } from "./defer";

describe("defer", () => {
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
