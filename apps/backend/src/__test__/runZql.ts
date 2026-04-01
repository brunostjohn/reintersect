import type { LiveSchema, Query, ReadonlyJSONValue } from "@reintersect/database/zero";
import { Duration, Effect } from "effect";
import { ZeroPgLiteTestService } from "@/__test__/db";

export const runZQL = Effect.fn("runZQL")(function* <
  TTable extends keyof LiveSchema["tables"],
  TReturn extends ReadonlyJSONValue | undefined = undefined,
>(query: Query<TTable, LiveSchema, TReturn>) {
  const { db } = yield* ZeroPgLiteTestService;

  return yield* Effect.tryPromise({
    // @ts-expect-error - this is actually fine. tbh i have no idea why its tweaking
    try: async () => await db.transaction(async (tx) => await tx.run<TTable, TReturn>(query)),
    catch: (error) => new Error("Failed to run ZQL", { cause: error }),
  }).pipe(Effect.timeout(Duration.seconds(5)));
});
