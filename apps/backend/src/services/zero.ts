import { queries, schema } from "@/zero";
import { serverMutators } from "@/mutations/server";
import { Effect } from "effect";
import { PrismaClientService } from "@reintersect/database";
import { handleMutateRequest, handleQueryRequest } from "@rocicorp/zero/server";
import { LivePrismaLayer } from "./prisma";
import { zeroPrisma } from "@rocicorp/zero/server/adapters/prisma";
import { DefaultContext, mustGetMutator, mustGetQuery, ReadonlyJSONValue } from "@rocicorp/zero";
import { ZeroError } from "@/errors";
export class Zero extends Effect.Service<Zero>()("@reintersect/backend/services/zero", {
  dependencies: [LivePrismaLayer],
  effect: Effect.gen(function* () {
    yield* Effect.logTrace("zero.init");

    const db = yield* PrismaClientService;
    const txn = zeroPrisma(schema, db);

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

                  return mutator.fn({ args, tx, ctx });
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
