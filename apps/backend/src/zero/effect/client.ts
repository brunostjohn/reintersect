import type {
  AnyTransaction,
  DefaultContext,
  DefaultSchema,
  DefaultWrappedTransaction,
  MutatorDefinition,
  ReadonlyJSONValue,
  Schema,
  Transaction,
} from "@reintersect/database/zero";
import type {
  MutatorDefinitionFunction,
  MutatorDefinitionTypes,
} from "@reintersect/database/zero/internals";
import type { Schema as LiveSchema } from "@/zero";
import { createTransactionLayer } from "@reintersect/effect/clientServices";
import { Effect, Schema as EffectSchema } from "effect";

export type MutatorDefinitionEffect<
  TOutput extends ReadonlyJSONValue | undefined,
  TContext,
  Success,
  Errors,
  Requirements,
> = (options: {
  args: TOutput;
  ctx: DefaultContext /** this is an ugly fix and needs to go */;
}) => Effect.Effect<Success, Errors, Requirements>;

interface RunMutatorOptions<TOutput, TContext, TSchema extends Schema, TWrappedTransaction> {
  args: TOutput;
  ctx: TContext;
  tx: Transaction<TSchema, TWrappedTransaction>;
}

export const defineEffectMutator = <
  TContext = DefaultContext,
  TInput extends ReadonlyJSONValue | undefined = undefined,
  TOutput extends ReadonlyJSONValue | undefined = TInput,
  TSchema extends Schema = DefaultSchema,
  TWrappedTransaction = DefaultWrappedTransaction,
  Success = void,
  Errors = never,
  Requirements = void,
>(
  validator: EffectSchema.Schema<TOutput, TInput>,
  mutator: MutatorDefinitionEffect<TOutput, TContext, Success, Errors, Requirements>,
): MutatorDefinition<TInput, TOutput, TContext, TWrappedTransaction> & {
  effect: MutatorDefinitionEffect<TOutput, TContext, Success, Errors, Requirements>;
} => {
  const decode = EffectSchema.decodeUnknownSync(validator);

  const runMutator: MutatorDefinitionFunction<
    TOutput,
    TContext,
    Transaction<TSchema, TWrappedTransaction>
  > = async (options: RunMutatorOptions<TOutput, TContext, TSchema, TWrappedTransaction>) => {
    const args = decode(options.args);
    const runnable = mutator({ args, ctx: options.ctx as DefaultContext }).pipe(
      Effect.provide(createTransactionLayer(options.tx as unknown as Transaction<LiveSchema>)),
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
          event: "completed_running_client_mutator",
          message: `Completed running client mutator ${mutator.name}`,
        }),
      ),
      Effect.tapError((error: unknown) => {
        if (error instanceof Error) {
          return Effect.logError(error.message);
        }
        return Effect.logError(error);
      }),
    );

    const result = await Effect.runPromiseExit(runnable as Effect.Effect<Success, Errors, never>);
    if (result._op === "Failure") {
      throw new Error("Effect Error", { cause: result });
    }
  };

  const mutatorDefinition: MutatorDefinition<TInput, TOutput, TContext, TWrappedTransaction> & {
    effect: MutatorDefinitionEffect<TOutput, TContext, Success, Errors, Requirements>;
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
