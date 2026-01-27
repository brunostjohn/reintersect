import { Effect, JSONSchema, Layer, Redacted, Schema } from "effect";
import { RetoolContext, RetoolRPC } from "retoolrpc";
import { Resource } from "@/resource";
import { log } from "@/log";
import { RuntimeService } from "@/services/runtime";
import { LayersProvidedByMainLiveUnmemoized } from "@/effects";
import { processSchema } from "./jsonToRpcSchema";
import {
  RetoolError,
  RetoolExecuteFunctionError,
  RetoolListenError,
  RetoolRegisterError,
} from "./errors";
import { RetoolRPCFunctionSpec } from "./types";

export class RetoolRPCService extends Effect.Service<RetoolRPCService>()(
  "@reintersect/worker/retoolRpc/RetoolRPCService",
  {
    dependencies: [Resource.Default, RuntimeService.Default],
    effect: Effect.gen(function* () {
      const resource = yield* Resource;
      const runtime = yield* RuntimeService;

      const retoolRpcResourceId = yield* resource.get("RETOOL_RPC_RESOURCE_ID");
      const retoolRpcToken = yield* resource.get("RETOOL_RPC_TOKEN");

      const rpc = yield* Effect.try({
        try: () =>
          new RetoolRPC({
            apiToken: Redacted.value(retoolRpcToken).value,
            resourceId: Redacted.value(retoolRpcResourceId).value,
            host: "https://reintersect.retool.com",
            environmentName: "production",
            pollingIntervalMs: 1000,
            pollingTimeoutMs: 5000,
            logger: log,
          }),
        catch: (error) => new RetoolError({ originalError: error }),
      });

      return {
        listen: Effect.tryPromise({
          try: async () => await rpc.listen(),
          catch: (error) => new RetoolListenError({ originalError: error }),
        }).pipe(Effect.withSpan("retoolRpc.listen"), Effect.fork),

        executeFunction: Effect.fn("retoolRpc.executeFunction")(function* (
          functionName: string,
          functionArguments: unknown,
          context: RetoolContext
        ) {
          return yield* Effect.tryPromise({
            try: async () => await rpc.executeFunction(functionName, functionArguments, context),
            catch: (error) => new RetoolExecuteFunctionError({ originalError: error }),
          });
        }),

        register: Effect.fn("retoolRpc.register")(function* <
          S extends Schema.Annotable.Any,
          A,
          E,
          R extends LayersProvidedByMainLiveUnmemoized,
          Run extends Effect.Effect<A, E, R>,
        >({ name, payload, run }: RetoolRPCFunctionSpec<S, A, E, R, Run>) {
          const jsonSchema = JSONSchema.make(payload) as JSONSchema.JsonSchema7Object;
          yield* Effect.logDebug(
            `Registering function ${name} with schema ${JSON.stringify(jsonSchema, null, 2)}`
          );

          // retool has a weird arguments format so we need to convert the schema to the arguments format
          const processed = yield* processSchema(jsonSchema);
          yield* Effect.logDebug(`Processed schema: ${JSON.stringify(processed, null, 2)}`);

          yield* Effect.tryPromise({
            try: async () =>
              await rpc.register({
                name,
                arguments: processed,
                implementation: async (args, ctx) => {
                  const runnable = Effect.gen(function* () {
                    yield* Effect.log(
                      `Running function Retool RPC ${name} with arguments: ${JSON.stringify(args, null, 2)}`
                    );

                    const parsed = yield* Schema.decodeUnknown<S["Type"], S["Type"], never>(
                      payload as S["Encoded"]
                    )(args).pipe(
                      Effect.withSpan(`retoolRpc.function.${name}.decode`),
                      Effect.tap(() => Effect.annotateCurrentSpan("args", args)),
                      Effect.onError((e) =>
                        Effect.logError(`Error decoding arguments for function ${name}`, {
                          cause: e,
                        })
                      )
                    );

                    return yield* run(parsed, ctx).pipe(
                      Effect.withSpan(`retoolRpc.function.${name}.run`),
                      Effect.onError((e) =>
                        Effect.logError(`Error running function ${name}`, { cause: e })
                      )
                    );
                  });

                  const res = await runtime.runPromiseExit(runnable);

                  return res._tag === "Success"
                    ? res.value
                    : new RetoolExecuteFunctionError({ originalError: res.cause });
                },
              }),
            catch: (error) => new RetoolRegisterError({ originalError: error }),
          });
        }),
      };
    }),
  }
) {
  static get layer() {
    return Layer.effectDiscard(
      Effect.gen(function* () {
        const rpc = yield* RetoolRPCService;

        yield* rpc.listen;
      })
    ).pipe(Layer.provide(RetoolRPCService.Default));
  }
}
