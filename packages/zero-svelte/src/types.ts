import type {
  DefaultContext,
  DefaultSchema,
  DefaultWrappedTransaction,
  MutateRequest,
  Mutator,
  ReadonlyJSONValue,
  Schema,
} from "@reintersect/database/zero";

export type ZeroMutationPhase = "client" | "server" | "lifecycle";

export interface ZeroMutationFailure {
  readonly error: unknown;
  readonly phase: ZeroMutationPhase;
}

export type ZeroMutationServerOutcome =
  | { readonly type: "success" }
  | { readonly type: "failure"; readonly failure: ZeroMutationFailure };

export interface ZeroMutationErrorReport extends ZeroMutationFailure {
  readonly mutatorName: string;
}

export interface ZeroMutationErrorNotification extends ZeroMutationErrorReport {
  readonly errorMessage?: string;
}

export type ZeroMutationErrorReporter = (report: ZeroMutationErrorReport) => void;
export type ZeroMutationErrorNotifier = (notification: ZeroMutationErrorNotification) => void;

export type Awaitable<T> = T | PromiseLike<T>;
export type ZeroSchema = Schema & {
  readonly enableLegacyMutators: false;
  readonly enableLegacyQueries: false;
};

interface BaseZeroMutationOptions<
  TInput extends ReadonlyJSONValue | undefined,
  TOnMutateResult,
  TSchema extends ZeroSchema,
  TContext extends DefaultContext,
  TWrappedTransaction,
> {
  readonly errorMessage?: string;
  readonly notifyError?: boolean;
  readonly key?: (args: TInput) => string;
  readonly mutator: Mutator<TInput, TSchema, TContext, TWrappedTransaction>;
  readonly onError?: (
    failure: ZeroMutationFailure,
    args: TInput,
    context: TOnMutateResult | undefined,
  ) => Awaitable<void>;
  readonly onMutate?: (args: TInput) => Awaitable<TOnMutateResult>;
  readonly onSuccess?: (args: TInput, context: TOnMutateResult | undefined) => Awaitable<void>;
}

export interface OptimisticZeroMutationOptions<
  TInput extends ReadonlyJSONValue | undefined,
  TOnMutateResult,
  TSchema extends ZeroSchema = DefaultSchema,
  TContext extends DefaultContext = DefaultContext,
  TWrappedTransaction = DefaultWrappedTransaction,
> extends BaseZeroMutationOptions<TInput, TOnMutateResult, TSchema, TContext, TWrappedTransaction> {
  readonly settlement?: "optimistic";
  readonly onServerFailure?: (
    failure: ZeroMutationFailure,
    args: TInput,
    context: TOnMutateResult | undefined,
  ) => Awaitable<void>;
  readonly onServerSettled?: (
    outcome: ZeroMutationServerOutcome,
    args: TInput,
    context: TOnMutateResult | undefined,
  ) => Awaitable<void>;
}

export interface AuthoritativeZeroMutationOptions<
  TInput extends ReadonlyJSONValue | undefined,
  TOnMutateResult,
  TSchema extends ZeroSchema = DefaultSchema,
  TContext extends DefaultContext = DefaultContext,
  TWrappedTransaction = DefaultWrappedTransaction,
> extends BaseZeroMutationOptions<TInput, TOnMutateResult, TSchema, TContext, TWrappedTransaction> {
  readonly settlement: "authoritative";
  readonly onServerFailure?: never;
  readonly onServerSettled?: never;
}

export type ZeroMutationOptions<
  TInput extends ReadonlyJSONValue | undefined,
  TOnMutateResult = undefined,
  TSchema extends ZeroSchema = DefaultSchema,
  TContext extends DefaultContext = DefaultContext,
  TWrappedTransaction = DefaultWrappedTransaction,
> =
  | OptimisticZeroMutationOptions<TInput, TOnMutateResult, TSchema, TContext, TWrappedTransaction>
  | AuthoritativeZeroMutationOptions<
      TInput,
      TOnMutateResult,
      TSchema,
      TContext,
      TWrappedTransaction
    >;

export interface ZeroMutation<TInput extends ReadonlyJSONValue | undefined> {
  readonly isPending: boolean;
  readonly isPendingFor: (key: string) => boolean;
  readonly mutate: (args: TInput) => Promise<void>;
}

export interface ZeroMutationInvocation<
  TInput extends ReadonlyJSONValue | undefined,
  TOnMutateResult,
  TSchema extends ZeroSchema,
  TContext extends DefaultContext,
  TWrappedTransaction,
> {
  readonly args: TInput;
  readonly config: ZeroMutationOptions<
    TInput,
    TOnMutateResult,
    TSchema,
    TContext,
    TWrappedTransaction
  >;
  readonly mutatorName: string;
  readonly request: MutateRequest<TInput, TSchema, TContext, TWrappedTransaction>;
}
