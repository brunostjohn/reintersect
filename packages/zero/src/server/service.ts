import type {
  DefaultContext,
  DefaultWrappedTransaction,
  ReadonlyJSONValue,
} from "@reintersect/database/zero";
import type { CircleChatServerLog } from "#mutations/circleChat/serverHooks";
import type { ServerDbTransaction } from "./circleChat";
import type {
  RunServerMutatorOptions,
  ServerZeroMutator,
  ServerZeroMutatorRunner,
  ServerZeroMutatorRuntime,
} from "./types";
import { CurrentProduct } from "@reintersect/effect/product";
import { wakeConnectDrain } from "@reintersect/effect/services/connect";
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
import { withCircleChatServerContext } from "./circleChat";
import { ServerZeroDatabase } from "./database";
import { mutationDefect, mutationFailure } from "./failure";

type ProvidedInTransaction = ServerDbTransaction | CircleChatServerLog;

type OutsideTransaction<Requirements> = Exclude<Requirements, ProvidedInTransaction>;

export class ServerZero extends Effect.Service<ServerZero>()("@reintersect/zero/ServerZero", {
  scoped: Effect.gen(function* () {
    const database = yield* ServerZeroDatabase;
    const deferredFibers = yield* FiberSet.make<void, never>();

    yield* Effect.addFinalizer(() => drainDeferredFibers(deferredFibers));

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
      runtime: Omit<ServerZeroMutatorRuntime<Requirements>, "context"> & {
        readonly context: EffectContext.Context<OutsideTransaction<Requirements>>;
      },
    ) =>
      Effect.gen(function* () {
        const deferred: Effect.Effect<unknown, unknown, never>[] = [];

        const result = yield* Effect.tryPromise({
          try: () =>
            deferredJobStore.run(deferred, () =>
              database.transaction((tx) =>
                (
                  mutator.fn as unknown as ServerZeroMutatorRunner<
                    Output,
                    Context,
                    OutsideTransaction<Requirements> | ProvidedInTransaction
                  >
                )(
                  { args, ctx, tx },
                  { ...runtime, context: withCircleChatServerContext(runtime.context, tx) },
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

        yield* FiberSet.run(deferredFibers, wakeConnectDrain);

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
        Effect.context<OutsideTransaction<Requirements>>(),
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
