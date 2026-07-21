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
import { deferredJobStore } from "@reintersect/effect/utils";
import { Cause, Effect, Context as EffectContext, Option } from "effect";
import { schema } from "@/schema";
import { mutationDefect, mutationFailure } from "./failure";

const flushDeferred = <Requirements>(
  effects: ReadonlyArray<Effect.Effect<unknown, unknown, Requirements>>,
  context: Option.Option<EffectContext.Context<Requirements>>,
) =>
  Effect.gen(function* () {
    const services = Option.getOrElse(
      context,
      () => EffectContext.empty() as EffectContext.Context<Requirements>,
    );

    yield* Effect.forEach(
      effects,
      (effect) =>
        effect.pipe(
          Effect.provide(services),
          Effect.catchAllCause((cause) =>
            Effect.logError("Deferred mutation effect failed after commit", {
              cause: Cause.pretty(cause),
            }),
          ),
        ),
      { concurrency: "unbounded", discard: true },
    );
  });

export class ServerZero extends Effect.Service<ServerZero>()("@reintersect/zero/ServerZero", {
  effect: Effect.gen(function* () {
    const prisma = yield* PrismaClientService;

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
      runtime: Option.Option<ServerZeroMutatorRuntime<Requirements>>,
    ) =>
      Effect.gen(function* () {
        const deferred: Effect.Effect<unknown, unknown, Requirements>[] = [];

        const result = yield* Effect.tryPromise({
          try: () =>
            deferredJobStore.run(deferred, () =>
              database.transaction((tx) =>
                (mutator.fn as unknown as ServerZeroMutatorRunner<Output, Context, Requirements>)(
                  { args, ctx, tx },
                  Option.getOrUndefined(runtime),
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

        yield* flushDeferred(
          deferred,
          runtime.pipe(Option.flatMap(({ context }) => Option.fromNullable(context))),
        );

        return result as Success;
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

      return yield* executeMutator(
        mutator,
        options,
        Option.some({
          configProvider,
          context: context as EffectContext.Context<Requirements>,
        }),
      );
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

      return yield* executeMutator(mutator, options, Option.some({ configProvider, context }));
    });

    return { runMutator, runServerMutator } as const;
  }),
}) {}
