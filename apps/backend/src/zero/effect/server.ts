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
import { type Context, Effect, Schema as EffectSchema, Layer } from "effect";
import { MockConfigProvider } from "@/__test__";
import { type LayersProvidedByMainLive, ReintersectRuntime } from "@/effects";

export type ServerMutatorDefinitionEffect<
  TOutput extends ReadonlyJSONValue | undefined,
  // TContext,
  // TTransaction,
  Success,
  Errors,
  Requirements,
> = (
  // biome-ignore lint/plugin/no-inline-object-types: public mutator callback options shape
  options: {
    args: TOutput;
    /** this is an ugly fix and needs to go */
    ctx: DefaultContext;
  },
) => Effect.Effect<Success, Errors, Requirements>;

export const defineServerEffectMutator = <
  TInput extends ReadonlyJSONValue | undefined = undefined,
  TOutput extends ReadonlyJSONValue | undefined = TInput,
  TSchema extends Schema = DefaultSchema,
  TContext = DefaultContext,
  TWrappedTransaction = DefaultWrappedTransaction,
  Success = void,
  Errors = never,
  Requirements extends LayersProvidedByMainLive | TransactionService =
    | LayersProvidedByMainLive
    | TransactionService,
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
    Requirements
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
    context?: Context.Context<unknown>,
  ) => {
    const altRunnable = context
      ? decode(options.args).pipe(
          Effect.flatMap((args) => mutator({ args, ctx: options.ctx as DefaultContext })),
          Effect.provide(createTransactionLayer(options.tx as unknown as Transaction<LiveSchema>)),
          Effect.provide(context),
          Effect.scoped,
          Effect.annotateLogs({
            mutationID: options.tx.mutationID,
            clientID: options.tx.clientID,
            location: options.tx.location,
            reason: options.tx.reason,
            mutator: mutator.name,
            ...options.ctx,
          }),
          Effect.withLogSpan(`zero.mutate.${mutator.name}`),
          Effect.tap(() =>
            Effect.annotateCurrentSpan({
              mutationID: options.tx.mutationID,
              clientID: options.tx.clientID,
              location: options.tx.location,
              reason: options.tx.reason,
              mutator: mutator.name,
              ...options.ctx,
            }),
          ),
          Effect.tap(() =>
            Effect.logTrace({
              event: "completed_running_server_mutator",
              message: `Completed running server mutator ${mutator.name}`,
            }),
          ),
          Effect.withConfigProvider(MockConfigProvider),
        )
      : undefined;
    const runnable = decode(options.args).pipe(
      Effect.flatMap((args) => mutator({ args, ctx: options.ctx as DefaultContext })),
      Effect.provide(
        Layer.mergeAll(createTransactionLayer(options.tx as unknown as Transaction<LiveSchema>)),
      ),
      Effect.scoped,
      Effect.annotateLogs({
        mutationID: options.tx.mutationID,
        clientID: options.tx.clientID,
        location: options.tx.location,
        reason: options.tx.reason,
        mutator: mutator.name,
        ...options.ctx,
      }),
      Effect.withLogSpan(`zero.mutate.${mutator.name}`),
      Effect.tap(() =>
        Effect.annotateCurrentSpan({
          mutationID: options.tx.mutationID,
          clientID: options.tx.clientID,
          location: options.tx.location,
          reason: options.tx.reason,
          mutator: mutator.name,
          ...options.ctx,
        }),
      ),
      Effect.tap(() =>
        Effect.logTrace({
          event: "completed_running_server_mutator",
          message: `Completed running server mutator ${mutator.name}`,
        }),
      ),
    );

    const altWrapped = altRunnable
      ? Effect.withConfigProvider(MockConfigProvider)(altRunnable)
      : undefined;

    const finalRunnable =
      altRunnable && altWrapped ? altWrapped : (runnable as Effect.Effect<Success, Errors, never>);
    const finalRuntime = altRunnable && altWrapped ? Effect : ReintersectRuntime;
    const result = await finalRuntime.runPromiseExit(
      Effect.gen(function* () {
        yield* Effect.logDebug(
          `running server mutator ${mutator.name} with altRunnable ${altRunnable ? "true" : "false"} and altWrapped ${altWrapped ? "true" : "false"}`,
        );
        return yield* finalRunnable;
      }),
    );

    if (result._op === "Failure") {
      throw new Error("Effect Error", { cause: result });
    }
  };

  const mutatorDefinition: MutatorDefinition<TInput, TOutput, TContext, TWrappedTransaction> & {
    effect: ServerMutatorDefinitionEffect<
      TOutput,
      // TContext,
      // Transaction<TSchema, TWrappedTransaction>,
      Success,
      Errors,
      Requirements
    >;
  } = {
    fn: runMutator as MutatorDefinitionFunction<TOutput, TContext, AnyTransaction>,
    validator: EffectSchema.standardSchemaV1(validator),
    "~": "MutatorDefinition" as unknown as MutatorDefinitionTypes<
      TInput,
      TOutput,
      TContext,
      TWrappedTransaction
    >,
    effect: mutator,
  };

  return mutatorDefinition;
};
