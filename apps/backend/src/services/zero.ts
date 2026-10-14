import type { RedisClientService } from "@reintersect/effect/services";
import * as OtelApi from "@opentelemetry/api";
import { assertAgentWritesAllowed } from "@reintersect/background-jobs/services";
import {
  type DefaultContext,
  mustGetMutator,
  mustGetQuery,
  type ReadonlyJSONValue,
} from "@reintersect/database/zero";
import { zeroDrizzle } from "@reintersect/database/zero/drizzle";
import { handleMutateRequest, handleQueryRequest } from "@reintersect/database/zero/server";
import { wakeConnectDrain } from "@reintersect/effect/services/connect";
import { deferredJobStore, drainDeferredFibers } from "@reintersect/effect/utils";
import { queries, schema } from "@reintersect/zero";
import { captureException } from "@sentry/bun";
import { Cause, Effect, FiberSet, Runtime } from "effect";
import { drizzle } from "#db";
import { ZeroError } from "#errors/index";
import { serverMutators } from "#mutations/server/index";

const tracer = OtelApi.trace.getTracer("reintersect-backend");

export class Zero extends Effect.Service<Zero>()("@reintersect/backend/services/zero", {
  scoped: Effect.gen(function* () {
    yield* Effect.logTrace("zero.init");

    const deferredFibers = yield* FiberSet.make();
    yield* Effect.addFinalizer(() => drainDeferredFibers(deferredFibers));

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
          const gateRuntime = yield* Effect.runtime<RedisClientService>();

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
                          if (name.startsWith("ai."))
                            await Runtime.runPromise(gateRuntime)(assertAgentWritesAllowed);

                          const mutator = mustGetMutator(serverMutators, name);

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

          yield* FiberSet.run(deferredFibers, wakeConnectDrain);
          yield* FiberSet.run(
            deferredFibers,
            Effect.forEach(
              deferred,
              (effect) =>
                effect.pipe(
                  Effect.catchAllCause((cause) =>
                    Effect.gen(function* () {
                      yield* Effect.logError(
                        "Deferred mutator effect failed after transaction commit",
                        {
                          cause,
                        },
                      );
                      yield* Effect.sync(() => captureException(Cause.squash(cause))).pipe(
                        Effect.asVoid,
                        Effect.catchAllCause((reportingCause) =>
                          Effect.logError("Failed to capture deferred mutator failure", {
                            cause: reportingCause,
                          }),
                        ),
                      );
                    }),
                  ),
                ),
              { concurrency: "unbounded", discard: true },
            ).pipe(
              Effect.withSpan("zero.deferred", {
                attributes: { "zero.deferred.count": deferred.length },
              }),
            ),
          );

          return result;
        }).pipe(
          Effect.withSpan("zero.handleMutateRequest"),
          Effect.tap(() =>
            Effect.annotateCurrentSpan({
              "zero.app_id": query.appID,
              "zero.schema": query.schema,
            }),
          ),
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
