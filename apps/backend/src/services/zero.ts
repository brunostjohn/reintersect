import {
  type DefaultContext,
  mustGetMutator,
  mustGetQuery,
  type ReadonlyJSONValue,
} from "@reintersect/database/zero";
import { zeroDrizzle } from "@reintersect/database/zero/drizzle";
import { handleMutateRequest, handleQueryRequest } from "@reintersect/database/zero/server";
import { Effect } from "effect";
import { drizzle } from "@/db";
import { ZeroError } from "@/errors";
import { serverMutators } from "@/mutations/server";
import { queries, schema } from "@/zero";

export class Zero extends Effect.Service<Zero>()("@reintersect/backend/services/zero", {
  effect: Effect.gen(function* () {
    yield* Effect.logTrace("zero.init");

    const txn = zeroDrizzle(schema, drizzle);

    return {
      tables: schema.tables,
      queries,
      handleMutateRequest: (
        json: unknown,
        query: { schema: string; appID: string },
        ctx: DefaultContext,
      ) =>
        Effect.tryPromise({
          try: async () =>
            await handleMutateRequest(
              txn,
              async (transact) =>
                transact(async (tx, name, args) => {
                  const mutator = mustGetMutator(serverMutators, name);

                  // @ts-expect-error - it doesn't need more arguments, no idea why you think this
                  return await mutator.fn({ args, tx, ctx });
                }),
              query,
              json as ReadonlyJSONValue,
            ),
          catch: (error) =>
            new ZeroError({ message: "Failed to handle mutate request", originalError: error }),
        }).pipe(
          Effect.withSpan("zero.handleMutateRequest"),
          Effect.tap(() => Effect.annotateCurrentSpan({ recordParams: query })),
        ),
      handleQueryRequest: (json: unknown, ctx: DefaultContext) =>
        Effect.tryPromise({
          try: async () =>
            await handleQueryRequest(
              (name, args) => {
                const query = mustGetQuery(queries, name);

                return query.fn({ args, ctx });
              },
              schema,
              json as ReadonlyJSONValue,
            ),
          catch: (error) =>
            new ZeroError({ message: "Failed to handle query request", originalError: error }),
        }).pipe(Effect.withSpan("zero.handleQueryRequest")),
    };
  }),
}) {}
