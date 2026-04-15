import type { LiveSchema } from "@reintersect/database/zero";
import { createTransactionLayer } from "@reintersect/effect/clientServices";
import { Cause, Effect, Exit } from "effect";
import { ZeroPgLiteTestService } from "@/__test__/db";

/**
 * Run an effect that requires TransactionService inside a Zero transaction.
 * On success the transaction commits; on failure it rolls back.
 */
export const runTransaction = <A, E>(
  effect: Effect.Effect<A, E, import("@reintersect/effect/clientServices").TransactionService>,
) =>
  Effect.gen(function* () {
    const { db } = yield* ZeroPgLiteTestService;

    return yield* Effect.tryPromise({
      try: () =>
        db.transaction(async (tx) => {
          const layer = createTransactionLayer(
            tx as unknown as import("@reintersect/database/zero").Transaction<LiveSchema>,
          );
          const exit = await Effect.runPromiseExit(effect.pipe(Effect.provide(layer)));
          if (Exit.isFailure(exit)) throw Cause.squash(exit.cause);
          return exit.value;
        }),
      catch: (error) => error as E,
    });
  });
