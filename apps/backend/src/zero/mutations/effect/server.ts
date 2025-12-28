import type { StandardSchemaV1 } from "@standard-schema/spec";
import type {
  MutatorDefinition,
  MutatorDefinitionFunction,
  MutatorDefinitionTypes,
} from "../../../../node_modules/@rocicorp/zero/out/zql/src/mutate/mutator";
import { Effect, Layer } from "effect";
import { createTransactionLayer, TransactionService } from "./txnService";
import type { Schema as LiveSchema } from "../../";
import {
  AnyTransaction,
  DefaultContext,
  DefaultSchema,
  DefaultWrappedTransaction,
  ReadonlyJSONValue,
  Schema,
  Transaction,
} from "@rocicorp/zero";
import { MainLive } from "@/effects";
import { Resource } from "@/resource";
import { PrismaClientService } from "@reintersect/database";
// import { RedisService } from "@/redisService";
import { BunContext } from "@effect/platform-bun/BunContext";
import { Scope } from "effect/Scope";
import { S3Service, MeilisearchService, PosthogService } from "@/services";
import { WorkflowEngine } from "@effect/workflow";
import { RunnerLayer } from "@/workflows/engine";
import { Context } from "effect";

export type ServerMutatorDefinitionEffect<
  TOutput extends ReadonlyJSONValue | undefined,
  TContext,
  TTransaction,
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
  Requirements extends
    | BunContext
    | PrismaClientService
    // | RedisService
    | Resource
    | Scope
    | TransactionService
    | MeilisearchService
    | WorkflowEngine.WorkflowEngine
    | PosthogService
    | S3Service =
    | BunContext
    | PrismaClientService
    | WorkflowEngine.WorkflowEngine
    // | RedisService
    | Resource
    | Scope
    | TransactionService
    | MeilisearchService
    | PosthogService
    | S3Service,
>(
  validator: StandardSchemaV1<TInput, TOutput>,
  mutator: ServerMutatorDefinitionEffect<
    TOutput,
    TContext,
    Transaction<TSchema, TWrappedTransaction>,
    Success,
    Errors,
    Requirements
  >
): MutatorDefinition<TInput, TOutput, TContext, TWrappedTransaction> & {
  effect: ServerMutatorDefinitionEffect<
    TOutput,
    TContext,
    Transaction<TSchema, TWrappedTransaction>,
    Success,
    Errors,
    Requirements
  >;
} => {
  const runMutator: MutatorDefinitionFunction<
    TOutput,
    TContext,
    Transaction<TSchema, TWrappedTransaction>
  > = async (
    options: {
      args: TOutput;
      ctx: TContext;
      tx: Transaction<TSchema, TWrappedTransaction>;
    },
    context?: Context.Context<unknown>
  ) => {
    const altRunnable = context
      ? mutator({ args: options.args, ctx: options.ctx as DefaultContext }).pipe(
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
            })
          ),
          Effect.tap(() =>
            Effect.logTrace({
              event: "completed_running_server_mutator",
              message: `Completed running server mutator ${mutator.name}`,
            })
          )
        )
      : undefined;
    const runnable = MainLive.pipe(
      Effect.scoped,
      Effect.andThen((memoized) =>
        mutator({ args: options.args, ctx: options.ctx as DefaultContext }).pipe(
          Effect.provide(
            Layer.mergeAll(
              createTransactionLayer(options.tx as unknown as Transaction<LiveSchema>),
              memoized,
              RunnerLayer
            )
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
            })
          ),
          Effect.tap(() =>
            Effect.logTrace({
              event: "completed_running_server_mutator",
              message: `Completed running server mutator ${mutator.name}`,
            })
          )
        )
      )
    );

    const result = await Effect.runPromiseExit(
      altRunnable ?? (runnable as Effect.Effect<Success, Errors, never>)
    );
    if (result._op === "Failure") {
      throw new Error("Effect Error", { cause: result });
    }
  };

  const mutatorDefinition: MutatorDefinition<TInput, TOutput, TContext, TWrappedTransaction> & {
    effect: ServerMutatorDefinitionEffect<
      TOutput,
      TContext,
      Transaction<TSchema, TWrappedTransaction>,
      Success,
      Errors,
      Requirements
    >;
  } = {
    fn: runMutator as MutatorDefinitionFunction<TOutput, TContext, AnyTransaction>,
    validator: validator,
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
