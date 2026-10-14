import type { LiveSchema, Transaction } from "@reintersect/database/zero";
import type { TransactionService } from "@reintersect/effect/clientServices";
import type { CircleChatServerLog } from "#mutations/circleChat/serverHooks";
import type { ServerDbTransaction } from "#server/circleChat/dbTransaction";
import { createTransactionLayer } from "@reintersect/effect/clientServices";
import { Cause, Effect, Exit } from "effect";
import { serverTransactionContext } from "#server/circleChat/serverLog";
import { ZeroPgLiteTestService } from "./db";

/**
 * Run an effect that requires TransactionService inside a Zero transaction.
 * On success the transaction commits; on failure it rolls back.
 */
export const runTransaction = <A, E>(
  effect: Effect.Effect<A, E, TransactionService | ServerDbTransaction | CircleChatServerLog>,
) =>
  Effect.gen(function* () {
    const { db } = yield* ZeroPgLiteTestService;

    return yield* Effect.tryPromise({
      try: () =>
        db.transaction(async (tx) => {
          const layer = createTransactionLayer(tx as unknown as Transaction<LiveSchema>);
          const exit = await Effect.runPromiseExit(
            effect.pipe(Effect.provide(layer), Effect.provide(serverTransactionContext(tx))),
          );
          if (Exit.isFailure(exit)) throw Cause.squash(exit.cause);
          return exit.value;
        }),
      catch: (error) => error as E,
    });
  });
