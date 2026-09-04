import type {
  AnyTransaction,
  DefaultContext,
  DefaultWrappedTransaction,
  MutatorDefinition,
  ReadonlyJSONValue,
} from "@reintersect/database/zero";
import type { AnalyticsProduct } from "@reintersect/effect/product";
import type { MutatorDefinitionEffect } from "@reintersect/zero/effect/client";
import type { ConfigProvider, Context } from "effect";

export type ServerZeroMutator<
  Context = DefaultContext,
  Input extends ReadonlyJSONValue | undefined = undefined,
  Output extends ReadonlyJSONValue | undefined = Input,
  WrappedTransaction = DefaultWrappedTransaction,
  Success = void,
  Error = never,
  Requirements = never,
> = MutatorDefinition<Input, Output, Context, WrappedTransaction> & {
  readonly effect: MutatorDefinitionEffect<Output, Context, Success, Error, Requirements>;
};

export interface RunServerMutatorOptions<Output, Context> {
  readonly args: Output;
  readonly ctx: Context;
}

export interface ServerZeroMutatorExecutionOptions<Output, Context> {
  readonly args: Output;
  readonly ctx: Context;
  readonly tx: AnyTransaction;
}

export interface ServerZeroMutatorRuntime<Requirements> {
  readonly product?: AnalyticsProduct;
  readonly configProvider: ConfigProvider.ConfigProvider;
  readonly context?: Context.Context<Requirements>;
}

export type ServerZeroMutatorRunner<Output, Context, Requirements> = (
  options: ServerZeroMutatorExecutionOptions<Output, Context>,
  runtime?: ServerZeroMutatorRuntime<Requirements>,
) => Promise<void>;
