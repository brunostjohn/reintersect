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
import type { schema } from "#schema";
import type { ServerZeroMutatorRuntime } from "#server/types";
import { createTransactionLayer } from "@reintersect/effect/clientServices";
import { CurrentProduct, mutationProduct } from "@reintersect/effect/product";
import { Context, Effect, Schema as EffectSchema } from "effect";
import { mutationError } from "./errors";

type LiveSchema = typeof schema;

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
  > = async (
    options: RunMutatorOptions<TOutput, TContext, TSchema, TWrappedTransaction>,
    runtime?: ServerZeroMutatorRuntime<unknown>,
  ) => {
    const args = decode(options.args);
    const runnable = mutator({
      args,
      ctx: {
        ...(options.ctx as DefaultContext),
        product: runtime?.product ?? mutationProduct(options.args),
      },
    }).pipe(
      Effect.locally(CurrentProduct, runtime?.product ?? mutationProduct(options.args)),
      Effect.provide(createTransactionLayer(options.tx as unknown as Transaction<LiveSchema>)),
      Effect.scoped,
      Effect.provide(runtime?.context ?? Context.empty()),
      Effect.catchIf(
        () => options.tx.reason === "rebase",
        (error: unknown) =>
          Effect.logWarning(
            "Zero mutator failed during rebase; the server result is authoritative",
            error,
          ),
      ),
      Effect.tapError((error: unknown) => Effect.logError("Zero mutator failed", error)),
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
    );

    const result = await Effect.runPromiseExit(runnable as Effect.Effect<Success, Errors, never>);
    if (result._op === "Failure") {
      throw mutationError(result);
    }
  };

  const mutatorDefinition: MutatorDefinition<TInput, TOutput, TContext, TWrappedTransaction> & {
    effect: MutatorDefinitionEffect<TOutput, TContext, Success, Errors, Requirements>;
  } = {
    fn: runMutator as MutatorDefinitionFunction<TOutput, TContext, AnyTransaction>,
    validator: EffectSchema.standardSchemaV1(validator, { onExcessProperty: "preserve" }),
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
