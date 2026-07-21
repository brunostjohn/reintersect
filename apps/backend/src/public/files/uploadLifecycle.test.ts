import { describe, expect, it } from "@effect/vitest";
import { Cause, Deferred, Effect, Exit, Fiber, Option, Ref } from "effect";
import { withPendingFileUpload } from "@/public/files/uploadLifecycle";

describe("withPendingFileUpload", () => {
  it.effect("marks a persisted pending upload as failed when interrupted during acquisition", () =>
    Effect.gen(function* () {
      const status = yield* Ref.make<"Initial" | "Pending" | "Failed">("Initial");
      const persisted = yield* Deferred.make<void>();
      const finishAcquire = yield* Deferred.make<void>();

      const fiber = yield* withPendingFileUpload({
        acquire: Effect.gen(function* () {
          yield* Ref.set(status, "Pending");
          yield* Deferred.succeed(persisted, undefined);
          yield* Deferred.await(finishAcquire);
        }),
        markFailed: Ref.set(status, "Failed"),
        use: Effect.never,
      }).pipe(Effect.fork);

      yield* Deferred.await(persisted);
      yield* Fiber.interruptFork(fiber);
      expect(yield* Ref.get(status)).toBe("Pending");

      yield* Deferred.succeed(finishAcquire, undefined);
      const exit = yield* Fiber.await(fiber);

      expect(Exit.isFailure(exit) && Cause.isInterruptedOnly(exit.cause)).toBe(true);
      expect(yield* Ref.get(status)).toBe("Failed");
    }),
  );

  it.effect("preserves acquisition failure without running use or cleanup", () =>
    Effect.gen(function* () {
      const originalError = { _tag: "PendingFileCreateError" as const };
      const useCalls = yield* Ref.make(0);
      const cleanupCalls = yield* Ref.make(0);

      const exit = yield* withPendingFileUpload({
        acquire: Effect.fail(originalError),
        markFailed: Ref.update(cleanupCalls, (count) => count + 1),
        use: Ref.update(useCalls, (count) => count + 1),
      }).pipe(Effect.exit);

      const failure = Exit.isFailure(exit) ? Cause.failureOption(exit.cause) : Option.none();
      expect(Option.getOrUndefined(failure)).toStrictEqual(originalError);
      expect(yield* Ref.get(useCalls)).toBe(0);
      expect(yield* Ref.get(cleanupCalls)).toBe(0);
    }),
  );
});
