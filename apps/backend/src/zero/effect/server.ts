import type {
  AnyTransaction,
  DefaultContext,
  DefaultSchema,
  DefaultWrappedTransaction,
  Schema as LiveSchema,
  MutatorDefinition,
  ReadonlyJSONValue,
  ZeroSchema as Schema,
  Transaction,
} from "@reintersect/database/zero";
import type {
  MutatorDefinitionFunction,
  MutatorDefinitionTypes,
} from "@reintersect/database/zero/internals";
import {
  createTransactionLayer,
  type TransactionService,
} from "@reintersect/effect/clientServices";
import { CurrentProduct, mutationProduct } from "@reintersect/effect/product";
import { withDeferredStore } from "@reintersect/effect/utils";
import { mutationError } from "@reintersect/zero/effect/errors";
import { CircleJoinLog } from "@reintersect/zero/mutations";
import {
  type ServerDbTransaction,
  type ServerZeroMutatorRuntime,
  serverTransactionContext,
} from "@reintersect/zero/server";
import { Effect, Schema as EffectSchema } from "effect";
import { circleJoinLog } from "#circleMembership/joinLog";
import { type LayersProvidedByMainLive, ReintersectRuntime } from "#effects";

export type ServerMutatorDefinitionEffect<
  TOutput extends ReadonlyJSONValue | undefined,
  // TContext,
  // TTransaction,
  Success,
  Errors,
  Requirements,
> = (options: {
  args: TOutput;
  /** this is an ugly fix and needs to go */
  ctx: DefaultContext;
}) => Effect.Effect<Success, Errors, Requirements>;

export const defineServerEffectMutator = <
  TInput extends ReadonlyJSONValue | undefined = undefined,
  TOutput extends ReadonlyJSONValue | undefined = TInput,
  TSchema extends Schema = DefaultSchema,
  TContext = DefaultContext,
  TWrappedTransaction = DefaultWrappedTransaction,
  Success = void,
  Errors = never,
  Requirements extends LayersProvidedByMainLive | TransactionService | ServerDbTransaction =
    | LayersProvidedByMainLive
    | TransactionService
    | ServerDbTransaction,
>(
  validator: EffectSchema.Schema<TOutput, TInput>,
  mutator: ServerMutatorDefinitionEffect<
    TOutput,
    // TContext,
    // Transaction<TSchema, TWrappedTransaction>,
    Success,
    Errors,
    Requirements
  >,
): MutatorDefinition<TInput, TOutput, TContext, TWrappedTransaction> & {
  effect: ServerMutatorDefinitionEffect<
    TOutput,
    // TContext,
    // Transaction<TSchema, TWrappedTransaction>,
    Success,
    Errors,
    Exclude<Requirements, TransactionService>
  >;
} => {
  const decode = EffectSchema.decodeUnknown(validator);

  const runMutator: MutatorDefinitionFunction<
    TOutput,
    TContext,
    Transaction<TSchema, TWrappedTransaction>
  > = async (
    // biome-ignore lint/plugin/no-inline-object-types: must match MutatorDefinitionFunction parameter shape from Zero
    options: {
      args: TOutput;
      ctx: TContext;
      tx: Transaction<TSchema, TWrappedTransaction>;
    },
    runtime?: ServerZeroMutatorRuntime<unknown>,
  ) => {
    const annotations = {
      mutationID: options.tx.mutationID,
      clientID: options.tx.clientID,
      location: options.tx.location,
      reason: options.tx.reason,
      mutator: mutator.name,
      ...options.ctx,
    };
    const program = decode(options.args).pipe(
      Effect.flatMap((args) =>
        mutator({
          args,
          ctx: {
            ...(options.ctx as DefaultContext),
            product: runtime?.product ?? mutationProduct(options.args),
          },
        }),
      ),
      Effect.provideServiceEffect(CircleJoinLog, circleJoinLog(options.ctx as DefaultContext)),
      Effect.provide(createTransactionLayer(options.tx as unknown as Transaction<LiveSchema>)),
      Effect.provide(serverTransactionContext(options.tx)),
    );
    const instrument = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      effect.pipe(
        Effect.scoped,
        Effect.annotateLogs(annotations),
        Effect.withSpan(`zero.mutate.${mutator.name}`),
        Effect.tap(() => Effect.annotateCurrentSpan(annotations)),
      );
    const altRunnable = runtime?.context
      ? instrument(program.pipe(Effect.provide(runtime.context)))
      : undefined;
    const runnable = instrument(program);

    const finalRunnable = altRunnable ?? (runnable as Effect.Effect<Success, Errors, never>);
    const finalRuntime = altRunnable ? Effect : ReintersectRuntime;
    const result = await finalRuntime.runPromiseExit(
      withDeferredStore(
        Effect.gen(function* () {
          yield* Effect.logDebug(
            `running server mutator ${mutator.name} with caller runtime ${altRunnable ? "true" : "false"}`,
          );
          return yield* finalRunnable.pipe(
            Effect.locally(CurrentProduct, runtime?.product ?? mutationProduct(options.args)),
          );
        }).pipe(
          runtime
            ? (effect) => Effect.withConfigProvider(effect, runtime.configProvider)
            : (effect) => effect,
        ),
      ),
    );

    if (result._op === "Failure") {
      throw mutationError(result);
    }
  };

  const mutatorDefinition: MutatorDefinition<TInput, TOutput, TContext, TWrappedTransaction> & {
    effect: ServerMutatorDefinitionEffect<
      TOutput,
      // TContext,
      // Transaction<TSchema, TWrappedTransaction>,
      Success,
      Errors,
      Exclude<Requirements, TransactionService>
    >;
  } = {
    fn: runMutator as MutatorDefinitionFunction<TOutput, TContext, AnyTransaction>,
    validator: EffectSchema.standardSchemaV1(validator, { onExcessProperty: "preserve" }),
    "~": "MutatorDefinition" as unknown as MutatorDefinitionTypes<
      TInput,
      TOutput,
      TContext,
      TWrappedTransaction
    >,
    effect: mutator as ServerMutatorDefinitionEffect<
      TOutput,
      Success,
      Errors,
      Exclude<Requirements, TransactionService>
    >,
  };

  return mutatorDefinition;
};
