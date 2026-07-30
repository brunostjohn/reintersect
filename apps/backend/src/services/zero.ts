import * as OtelApi from "@opentelemetry/api";
import {
  type DefaultContext,
  mustGetMutator,
  mustGetQuery,
  type ReadonlyJSONValue,
} from "@reintersect/database/zero";
import { zeroDrizzle } from "@reintersect/database/zero/drizzle";
import { handleMutateRequest, handleQueryRequest } from "@reintersect/database/zero/server";
import { deferredJobStore } from "@reintersect/effect/utils";
import { queries, schema } from "@reintersect/zero";
import { captureException } from "@sentry/bun";
import { Cause, Effect } from "effect";
import { drizzle } from "#db";
import { ZeroError } from "#errors/index";
import { serverMutators } from "#mutations/server/index";

const tracer = OtelApi.trace.getTracer("reintersect-backend");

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
        Effect.gen(function* () {
          // biome-ignore lint/suspicious/noExplicitAny: type erasure for deferred storage
          const deferred: Effect.Effect<any, any, never>[] = [];

          const result = yield* Effect.tryPromise({
            try: () =>
              deferredJobStore.run(deferred, () =>
                handleMutateRequest({
                  dbProvider: txn,
                  handler: async (transact) =>
                    transact(async (tx, name, args) =>
                      tracer.startActiveSpan(`zero.dispatch.${name}`, async (span) => {
                        try {
                          span.setAttributes({
                            "zero.mutator": name,
                            "zero.memberId": ctx.memberId,
                            "zero.orgId": ctx.orgId,
                          });
                          const mutator = mustGetMutator(serverMutators, name);

                          // @ts-expect-error - it doesn't need more arguments, no idea why you think this
                          return await mutator.fn({ args, tx, ctx });
                        } catch (error) {
                          if (error instanceof Error) span.recordException(error);
                          span.setStatus({ code: OtelApi.SpanStatusCode.ERROR });
                          throw error;
                        } finally {
                          span.end();
                        }
                      }),
                    ),
                  query,
                  body: json as ReadonlyJSONValue,
                  userID: ctx.userId,
                }),
              ),
            catch: (error) =>
              new ZeroError({ message: "Failed to handle mutate request", originalError: error }),
          });

          // Transaction committed — run all deferred effects
          yield* Effect.all(
            deferred.map((effect) =>
              effect.pipe(
                Effect.catchAllCause((cause) =>
                  Effect.gen(function* () {
                    yield* Effect.logError(
                      "Deferred mutator effect failed after transaction commit",
                      {
                        cause,
                      },
                    );
                    yield* captureExceptionBestEffort(Cause.squash(cause));
                  }),
                ),
              ),
            ),
            { concurrency: "unbounded" },
          );

          return result;
        }).pipe(
          Effect.withSpan("zero.handleMutateRequest"),
          Effect.tap(() => Effect.annotateCurrentSpan({ recordParams: query })),
        ),
      handleQueryRequest: (json: unknown, ctx: DefaultContext) =>
        Effect.tryPromise({
          try: async () =>
            await handleQueryRequest({
              handler: (name, args) => {
                const query = mustGetQuery(queries, name);

                return query.fn({ args, ctx });
              },
              schema,
              query: {},
              body: json as ReadonlyJSONValue,
              userID: ctx.userId,
            }),
          catch: (error) =>
            new ZeroError({ message: "Failed to handle query request", originalError: error }),
        }).pipe(Effect.withSpan("zero.handleQueryRequest")),
    };
  }),
}) {}

const captureExceptionBestEffort = (error: unknown) =>
  Effect.sync(() => captureException(error)).pipe(
    Effect.asVoid,
    Effect.catchAllCause((cause) =>
      Effect.logError("Failed to capture deferred mutator failure", { cause }),
    ),
  );
