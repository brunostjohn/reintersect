import type {
  DefaultContext,
  DefaultWrappedTransaction,
  ReadonlyJSONValue,
} from "@reintersect/database/zero";
import type {
  RunServerMutatorOptions,
  ServerZeroMutator,
  ServerZeroMutatorRunner,
  ServerZeroMutatorRuntime,
} from "./types";
import { PrismaClientService } from "@reintersect/database";
import { zeroPrisma } from "@reintersect/database/zero/server";
import { CurrentProduct } from "@reintersect/effect/product";
import { deferredJobStore, drainDeferredFibers } from "@reintersect/effect/utils";
import {
  Cause,
  Effect,
  type Context as EffectContext,
  Fiber,
  FiberRef,
  FiberSet,
  Option,
} from "effect";
import { schema } from "#schema";
import { mutationDefect, mutationFailure } from "./failure";

export class ServerZero extends Effect.Service<ServerZero>()("@reintersect/zero/ServerZero", {
  scoped: Effect.gen(function* () {
    const prisma = yield* PrismaClientService;
    const deferredFibers = yield* FiberSet.make<void, never>();

    yield* Effect.addFinalizer(() => drainDeferredFibers(deferredFibers));

    const database = zeroPrisma(
      { ...schema, enableLegacyQueries: false, enableLegacyMutators: false },
      prisma,
    );

    const executeMutator = <
      Context = DefaultContext,
      Input extends ReadonlyJSONValue | undefined = undefined,
      Output extends ReadonlyJSONValue | undefined = Input,
      WrappedTransaction = DefaultWrappedTransaction,
      Success = void,
      Error = never,
      Requirements = never,
    >(
      mutator: ServerZeroMutator<
        Context,
        Input,
        Output,
        WrappedTransaction,
        Success,
        Error,
        Requirements
      >,
      { args, ctx }: RunServerMutatorOptions<Output, Context>,
      runtime: ServerZeroMutatorRuntime<Requirements>,
    ) =>
      Effect.gen(function* () {
        const deferred: Effect.Effect<unknown, unknown, never>[] = [];

        const result = yield* Effect.tryPromise({
          try: () =>
            deferredJobStore.run(deferred, () =>
              database.transaction((tx) =>
                (mutator.fn as unknown as ServerZeroMutatorRunner<Output, Context, Requirements>)(
                  { args, ctx, tx },
                  runtime,
                ),
              ),
            ),
          catch: (error) => error,
        }).pipe(
          Effect.catchAll((error) =>
            mutationFailure<Error>(error).pipe(
              Option.match({
                onNone: () => Effect.die(mutationDefect(error)),
                onSome: Effect.fail,
              }),
            ),
          ),
        );

        const deferredFiber = yield* FiberSet.run(
          deferredFibers,
          Effect.forEach(
            deferred,
            (effect) =>
              effect.pipe(
                Effect.catchAllCause((cause) =>
                  Effect.logError("Deferred mutation effect failed after commit", {
                    cause: Cause.pretty(cause),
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

        return [result as Success, deferredFiber] as const;
      });

    const runMutator = Effect.fn("ServerZero.runMutator")(function* <
      Context = DefaultContext,
      Input extends ReadonlyJSONValue | undefined = undefined,
      Output extends ReadonlyJSONValue | undefined = Input,
      WrappedTransaction = DefaultWrappedTransaction,
      Success = void,
      Error = never,
      Requirements = never,
    >(
      mutator: ServerZeroMutator<
        Context,
        Input,
        Output,
        WrappedTransaction,
        Success,
        Error,
        Requirements
      >,
      options: RunServerMutatorOptions<Output, Context>,
    ) {
      const [context, configProvider] = yield* Effect.all([
        Effect.context<never>(),
        Effect.configProviderWith(Effect.succeed),
      ]);

      const product = yield* FiberRef.get(CurrentProduct);
      const [result, deferredFiber] = yield* executeMutator(mutator, options, {
        product,
        configProvider,
        context: context as EffectContext.Context<Requirements>,
      });

      yield* Fiber.join(deferredFiber);

      return result;
    });

    const runServerMutator = Effect.fn("ServerZero.runServerMutator")(function* <
      Context = DefaultContext,
      Input extends ReadonlyJSONValue | undefined = undefined,
      Output extends ReadonlyJSONValue | undefined = Input,
      WrappedTransaction = DefaultWrappedTransaction,
      Success = void,
      Error = never,
      Requirements = never,
    >(
      mutator: ServerZeroMutator<
        Context,
        Input,
        Output,
        WrappedTransaction,
        Success,
        Error,
        Requirements
      >,
      options: RunServerMutatorOptions<Output, Context>,
    ) {
      const [context, configProvider] = yield* Effect.all([
        Effect.context<Requirements>(),
        Effect.configProviderWith(Effect.succeed),
      ]);

      const product = yield* FiberRef.get(CurrentProduct);
      const [result] = yield* executeMutator(mutator, options, {
        configProvider,
        context,
        product,
      });

      return result;
    });

    return { runMutator, runServerMutator } as const;
  }),
}) {}
